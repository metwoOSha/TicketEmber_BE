import type { Movie, Prisma } from '../../generated/prisma/client.js';
import { ScreeningSeatStatus } from '../../generated/prisma/enums.js';
import { formatLabel } from '../../common/utils/screening-format.js';

export const SESSION_INCLUDE = {
    hall: { select: { name: true } },
    seats: { select: { status: true, heldUntil: true } },
} satisfies Prisma.ScreeningInclude;

export type SessionRow = Prisma.ScreeningGetPayload<{ include: typeof SESSION_INCLUDE }>;

export function toMovie(movie: Movie) {
    return {
        id: movie.id,
        title: movie.title,
        genres: movie.genres,
        durationMin: movie.runtimeMinutes,
        rating: movie.rating,
        posterPath: movie.posterPath,
        tint: movie.tint,
    };
}

export function toMovieDetails(movie: Movie) {
    return {
        ...toMovie(movie),
        status: movie.status.toLowerCase(),
        opensAt: movie.opensAt,
        year: movie.releaseDate?.getUTCFullYear() ?? null,
        ageRating: movie.ageRating,
        originalLanguage: movie.originalLanguage,
        overview: movie.overview,
        trailerKey: movie.trailerKey,
        director: null,
        backdropPath: null,
        cast: [],
        stills: [],
    };
}

export function toSession(screening: SessionRow, now: Date) {
    const seatsFree = screening.seats.filter(
        (seat) =>
            seat.status === ScreeningSeatStatus.FREE ||
            (seat.status === ScreeningSeatStatus.HELD && seat.heldUntil !== null && seat.heldUntil <= now)
    ).length;

    return {
        id: screening.id,
        movieId: screening.movieId,
        startsAt: screening.startsAt,
        endsAt: screening.endsAt,
        format: formatLabel(screening.format),
        language: screening.language,
        hall: screening.hall.name,
        seatsFree,
        seatsTotal: screening.seats.length,
        priceFromCents: screening.standardPrice,
        priceToCents: screening.premiumPrice,
    };
}