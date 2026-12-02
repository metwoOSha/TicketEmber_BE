import type { Movie } from '../../../generated/prisma/client.js';

export type MovieStats = { showtimesThisWeek: number; soldUpcoming: number };

export const EMPTY_STATS: MovieStats = { showtimesThisWeek: 0, soldUpcoming: 0 };

export function toAdminMovie(movie: Movie, stats: MovieStats = EMPTY_STATS) {
    return {
        id: movie.id,
        title: movie.title,
        year: movie.releaseDate?.getUTCFullYear() ?? null,
        genres: movie.genres,
        durationMin: movie.runtimeMinutes,
        ageRating: movie.ageRating ?? '',
        tmdbId: movie.tmdbId,
        tmdbRating: movie.rating,
        status: movie.status.toLowerCase(),
        opensAt: movie.opensAt?.toISOString() ?? null,
        overview: movie.overview ?? '',
        posterPath: movie.posterPath,
        trailerKey: movie.trailerKey,
        originalLanguage: movie.originalLanguage,
        tint: movie.tint,
        lastSyncedAt: movie.lastSyncedAt?.toISOString() ?? null,
        ...stats,
    };
}
