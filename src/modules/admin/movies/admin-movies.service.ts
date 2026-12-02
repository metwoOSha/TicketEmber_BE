import { Injectable, NotFoundException } from '@nestjs/common';
import { ScreeningSeatStatus, ScreeningStatus } from '../../../generated/prisma/enums.js';
import { cinemaDate, cinemaTime } from '../../../common/utils/cinema-time.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { MoviesService } from '../../movies/movies.service.js';
import { TmdbService } from '../../movies/tmdb.service.js';
import { EMPTY_STATS, toAdminMovie, type MovieStats } from './admin-movies.mapper.js';

const WEEK_MS = 7 * 24 * 60 * 60_000;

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
