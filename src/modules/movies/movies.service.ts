import { Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { MovieStatus, ScreeningStatus } from '../../generated/prisma/enums.js';
import { tintFor } from '../../common/utils/tint.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { TmdbService } from './tmdb.service.js';
import { cinemaDate, cinemaDayRange } from '../../common/utils/cinema-time.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { SESSION_INCLUDE, toMovie, toMovieDetails, toSession } from './movie.mapper.js';
import type { TmdbMovie } from './tmdb.types.js';

const SESSION_DAYS = 14;
const MORE_MOVIES = 8;
const SEARCH_LIMIT = 20;
const SEARCH_SESSIONS = 3;
const SHOWING_SESSIONS = 20;

@Injectable()
export class MoviesService {
    constructor(
        private readonly prismaService: PrismaService,
        private readonly tmdbService: TmdbService
    ) {}

    async importFromTmdb(tmdbId: number, status: MovieStatus = MovieStatus.NOW, opensAt: Date | null = null) {
        const savedMovie = await this.prismaService.movie.findUnique({ where: { tmdbId } });

        if (savedMovie) return savedMovie;

        const tmdbMovie = await this.tmdbService.getMovie(tmdbId);

        if (!tmdbMovie.runtime) {
            throw new UnprocessableEntityException(`Movie ${tmdbId} has no runtime in TMDB and cannot be imported`);
        }

        return await this.prismaService.movie.create({
            data: {
                tmdbId: tmdbMovie.id,
                ...this.fromTmdb(tmdbMovie, tmdbMovie.runtime),
                tint: tintFor(tmdbMovie.id),
                status,
                opensAt,
            },
        });
    }

    async refreshFromTmdb(id: number, tmdbId: number) {
        const tmdbMovie = await this.tmdbService.getMovie(tmdbId);
        if (!tmdbMovie.runtime) return;

        await this.prismaService.movie.update({
            where: { id },
            data: this.fromTmdb(tmdbMovie, tmdbMovie.runtime),
        });
    }

    async findAll() {
        return await this.prismaService.movie.findMany({
            where: { status: { not: MovieStatus.ARCHIVED } },
            orderBy: { createdAt: 'desc' },
        });
    }

    async findUpcoming() {
        const movies = await this.prismaService.movie.findMany({
            where: { status: MovieStatus.SOON },
            orderBy: [{ opensAt: { sort: 'asc', nulls: 'last' } }, { title: 'asc' }],
        });

        return movies.map((movie) => ({ ...toMovie(movie), opensAt: movie.opensAt, releaseDate: movie.releaseDate }));
    }

    async search(q: string) {
        const movies = await this.prismaService.movie.findMany({
            where: {
                title: { contains: q, mode: 'insensitive' },
                status: { in: [MovieStatus.NOW, MovieStatus.SOON] },
            },
            include: {
                screenings: {
                    where: { status: ScreeningStatus.ACTIVE, startsAt: { gt: new Date() } },
                    select: { startsAt: true },
                    orderBy: { startsAt: 'asc' },
                    take: SEARCH_SESSIONS,
                },
            },
            orderBy: { title: 'asc' },
            take: SEARCH_LIMIT,
        });

        return {
            nowShowing: movies
                .filter((movie) => movie.status === MovieStatus.NOW)
                .map((movie) => ({
                    ...toMovie(movie),
                    year: movie.releaseDate?.getUTCFullYear() ?? null,
                    nextSessions: movie.screenings.map((screening) => screening.startsAt),
                })),
            comingSoon: movies
                .filter((movie) => movie.status === MovieStatus.SOON)
                .map((movie) => ({
                    ...toMovie(movie),
                    year: movie.releaseDate?.getUTCFullYear() ?? null,
                    opensAt: movie.opensAt,
                })),
        };
    }

    async findShowing(date: string) {
        const { from, to } = cinemaDayRange(date);
        const now = new Date();
        const start = from > now ? from : now;
        const upcoming = { status: ScreeningStatus.ACTIVE, startsAt: { gte: start } } satisfies Prisma.ScreeningWhereInput;

        const movies = await this.prismaService.movie.findMany({
            where: {
                OR: [{ status: MovieStatus.NOW }, { screenings: { some: { ...upcoming, startsAt: { gte: start, lt: to } } } }],
            },
            include: {
                screenings: { where: upcoming, include: SESSION_INCLUDE, orderBy: { startsAt: 'asc' }, take: SHOWING_SESSIONS },
            },
            orderBy: { title: 'asc' },
        });

        const showing = movies.map((movie) => {
            const first = movie.screenings[0];
            const sessionsDate = first ? cinemaDate(first.startsAt) : null;
            const screenings = movie.screenings.filter((screening) => cinemaDate(screening.startsAt) === sessionsDate);

            return {
                ...toMovie(movie),
                sessionsDate,
                sessions: screenings.map((screening) => toSession(screening, now)),
            };
        });

        return showing.sort((a, b) => (a.sessionsDate ?? '9999-12-31').localeCompare(b.sessionsDate ?? '9999-12-31'));
    }

    async findOne(id: number) {
        const movie = await this.prismaService.movie.findUnique({
            where: { id },
        });

        if (!movie) {
            throw new NotFoundException(`Movie ${id} not found`);
        }

        return toMovieDetails(movie);
    }

    async findSessions(id: number) {
        const now = new Date();

        const screenings = await this.prismaService.screening.findMany({
            where: {
                movieId: id,
                status: ScreeningStatus.ACTIVE,
                endsAt: { gt: now },
                startsAt: { lt: new Date(now.getTime() + SESSION_DAYS * 24 * 60 * 60 * 1000) },
            },
            include: SESSION_INCLUDE,
            orderBy: { startsAt: 'asc' },
        });

        return screenings.map((screening) => toSession(screening, now));
    }

    async findMore(id: number) {
        const movies = await this.prismaService.movie.findMany({
            where: {
                id: { not: id },
                status: MovieStatus.NOW,
                screenings: { some: { status: ScreeningStatus.ACTIVE, startsAt: { gt: new Date() } } },
            },
            orderBy: [{ rating: { sort: 'desc', nulls: 'last' } }, { title: 'asc' }],
            take: MORE_MOVIES,
        });

        return movies.map(toMovie);
    }

    private fromTmdb(tmdbMovie: TmdbMovie, runtime: number) {
        return {
            title: tmdbMovie.title,
            overview: tmdbMovie.overview || null,
            runtimeMinutes: runtime,
            posterPath: tmdbMovie.poster_path,
            releaseDate: tmdbMovie.release_date ? new Date(tmdbMovie.release_date) : null,
            genres: tmdbMovie.genres.map((genre) => genre.name),
            rating: tmdbMovie.vote_average,
            originalLanguage: tmdbMovie.original_language.slice(0, 8),
            ageRating: this.tmdbService.ageRating(tmdbMovie),
            trailerKey: this.tmdbService.trailerKey(tmdbMovie),
            lastSyncedAt: new Date(),
        };
    }
}
