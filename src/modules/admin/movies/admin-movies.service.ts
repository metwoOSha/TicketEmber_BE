import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { MovieStatus, ScreeningSeatStatus, ScreeningStatus } from '../../../generated/prisma/enums.js';
import { cinemaDate, cinemaTime } from '../../../common/utils/cinema-time.js';
import { tintFor } from '../../../common/utils/tint.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { MoviesService } from '../../movies/movies.service.js';
import { TmdbService } from '../../movies/tmdb.service.js';
import { EMPTY_STATS, toAdminMovie, type MovieStats } from './admin-movies.mapper.js';
import type { SaveMovieDto } from './dto/save-movie.dto.js';

const WEEK_MS = 7 * 24 * 60 * 60_000;
const TMDB_RESULTS = 8;

@Injectable()
export class AdminMoviesService {
    constructor(
        private readonly prismaService: PrismaService,
        private readonly moviesService: MoviesService,
        private readonly tmdbService: TmdbService
    ) {}

    async findAll() {
        const [movies, stats] = await Promise.all([
            this.prismaService.movie.findMany({ orderBy: [{ status: 'asc' }, { title: 'asc' }] }),
            this.stats(),
        ]);

        return movies.map((movie) => toAdminMovie(movie, stats.get(movie.id)));
    }

    async findOne(id: number) {
        const movie = await this.prismaService.movie.findUnique({ where: { id } });

        if (!movie) {
            throw new NotFoundException(`Movie ${id} not found`);
        }

        const stats = await this.stats(id);
        return toAdminMovie(movie, stats.get(id));
    }

    async create(dto: SaveMovieDto) {
        const movie = await this.prismaService.movie.create({
            data: { ...this.toData(dto), tint: tintFor(Date.now()) },
        });

        return toAdminMovie(movie);
    }

    async update(id: number, dto: SaveMovieDto) {
        const movie = await this.findOne(id);

        if (dto.status === 'archived' && movie.status !== 'archived') {
            this.assertCanArchive(movie);
        }

        const updated = await this.prismaService.movie.update({ where: { id }, data: this.toData(dto) });
        return toAdminMovie(updated, { showtimesThisWeek: movie.showtimesThisWeek, soldUpcoming: movie.soldUpcoming });
    }

    async archive(id: number) {
        const movie = await this.findOne(id);
        this.assertCanArchive(movie);

        const updated = await this.prismaService.movie.update({ where: { id }, data: { status: MovieStatus.ARCHIVED } });
        return toAdminMovie(updated, { showtimesThisWeek: movie.showtimesThisWeek, soldUpcoming: movie.soldUpcoming });
    }

    async importFromTmdb(tmdbId: number) {
        const movie = await this.moviesService.importFromTmdb(tmdbId);
        return await this.findOne(movie.id);
    }

    async searchTmdb(query: string) {
        const results = (await this.tmdbService.searchMovies(query)).slice(0, TMDB_RESULTS);

        const [directors, saved] = await Promise.all([
            Promise.allSettled(results.map((result) => this.tmdbService.getDirector(result.id))),
            this.prismaService.movie.findMany({
                where: { tmdbId: { in: results.map((result) => result.id) } },
                select: { tmdbId: true },
            }),
        ]);
        const savedIds = new Set(saved.map((movie) => movie.tmdbId));

        return results.map((result, index) => {
            const director = directors[index];

            return {
                tmdbId: result.id,
                title: result.title,
                year: result.release_date ? Number(result.release_date.slice(0, 4)) : null,
                director: director.status === 'fulfilled' ? director.value : null,
                tint: tintFor(result.id),
                added: savedIds.has(result.id),
            };
        });
    }

    private assertCanArchive(stats: MovieStats) {
        if (stats.soldUpcoming > 0) {
            throw new ConflictException(`Movie has sold tickets for ${stats.soldUpcoming} upcoming showtime(s). Cancel them first.`);
        }
    }

    private toData(dto: SaveMovieDto) {
        return {
            title: dto.title,
            runtimeMinutes: dto.durationMin,
            releaseDate: dto.year ? new Date(Date.UTC(dto.year, 0, 1)) : null,
            ageRating: dto.ageRating || null,
            status: dto.status.toUpperCase() as MovieStatus,
            opensAt: dto.opensAt ?? null,
            overview: dto.overview || null,
            trailerKey: dto.trailerKey || null,
            originalLanguage: dto.originalLanguage,
            genres: dto.genres,
        };
    }

    /** Showtimes from today to a week ahead, and upcoming showtimes that already sold tickets, per movie */
    private async stats(movieId?: number): Promise<Map<number, MovieStats>> {
        const now = new Date();
        const today = cinemaTime(cinemaDate(now));
        const active = { movieId, status: ScreeningStatus.ACTIVE };

        const [thisWeek, sold] = await Promise.all([
            this.prismaService.screening.groupBy({
                by: ['movieId'],
                where: { ...active, startsAt: { gte: today, lt: new Date(today.getTime() + WEEK_MS) } },
                _count: { _all: true },
            }),
            this.prismaService.screening.groupBy({
                by: ['movieId'],
                where: { ...active, startsAt: { gt: now }, seats: { some: { status: ScreeningSeatStatus.SOLD } } },
                _count: { _all: true },
            }),
        ]);

        const stats = new Map<number, MovieStats>();
        const get = (id: number) => stats.get(id) ?? { ...EMPTY_STATS };

        for (const row of thisWeek) stats.set(row.movieId, { ...get(row.movieId), showtimesThisWeek: row._count._all });
        for (const row of sold) stats.set(row.movieId, { ...get(row.movieId), soldUpcoming: row._count._all });

        return stats;
    }
}
