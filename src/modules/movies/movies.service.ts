import { Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { MovieStatus, ScreeningStatus } from '../../generated/prisma/enums.js';
import { tintFor } from '../../common/utils/tint.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { TmdbService } from './tmdb.service.js';
import { cinemaDayRange } from '../../common/utils/cinema-time.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { SESSION_INCLUDE, toMovie, toMovieDetails, toSession } from './movie.mapper.js';

const SESSION_DAYS = 14;
const MORE_MOVIES = 8;

@Injectable()
export class MoviesService {
    constructor(
        private readonly prismaService: PrismaService,
        private readonly tmdbService: TmdbService
    ) {}

    async importFromTmdb(tmdbId: number) {
        const savedMovie = await this.prismaService.movie.findUnique({ where: { tmdbId } });

        if (savedMovie) return savedMovie;

        const tmdbMovie = await this.tmdbService.getMovie(tmdbId);

        if (!tmdbMovie.runtime) {
            throw new UnprocessableEntityException(`Movie ${tmdbId} has no runtime in TMDB and cannot be imported`);
        }

        return await this.prismaService.movie.create({
            data: {
                tmdbId: tmdbMovie.id,
                title: tmdbMovie.title,
                overview: tmdbMovie.overview || null,
                runtimeMinutes: tmdbMovie.runtime,
                posterPath: tmdbMovie.poster_path,
                releaseDate: tmdbMovie.release_date ? new Date(tmdbMovie.release_date) : null,
                genres: tmdbMovie.genres.map((genre) => genre.name),
                rating: tmdbMovie.vote_average,
                originalLanguage: tmdbMovie.original_language.slice(0, 8),
                ageRating: this.tmdbService.ageRating(tmdbMovie),
                trailerKey: this.tmdbService.trailerKey(tmdbMovie),
                tint: tintFor(tmdbMovie.id),
                lastSyncedAt: new Date(),
            },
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

    async findShowing(date: string) {
        const { from, to } = cinemaDayRange(date);
        const dayScreenings = {
            status: ScreeningStatus.ACTIVE,
            startsAt: { gte: from, lt: to },
        } satisfies Prisma.ScreeningWhereInput;

        const movies = await this.prismaService.movie.findMany({
            where: { screenings: { some: dayScreenings } },
            include: {
                screenings: { where: dayScreenings, include: SESSION_INCLUDE, orderBy: { startsAt: 'asc' } },
            },
            orderBy: { title: 'asc' },
        });

        const now = new Date();

        return movies.map((movie) => ({
            ...toMovie(movie),
            sessions: movie.screenings.map((screening) => toSession(screening, now)),
        }));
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
}
