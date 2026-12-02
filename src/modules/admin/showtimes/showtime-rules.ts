/** Minutes the hall needs between two showtimes. Screening.endsAt already includes them. */
export const CLEANING_MINUTES = 20;

/** Fewer free seats than this and a showtime is "almost full" */
export const ALMOST_FULL_SEATS = 10;

const FIVE_MINUTES = 5 * 60_000;

export type ShowtimeStatus = 'finished' | 'running' | 'on-sale' | 'almost-full' | 'sold-out' | 'cancelled';

/** endsAt with cleaning -> when the film itself ends */
export function filmEndsAt(endsAt: Date): Date {
    return new Date(endsAt.getTime() - CLEANING_MINUTES * 60_000);
}

/** The first start time after a showtime, rounded up to 5 minutes */
export function nextFreeStart(endsAt: Date): Date {
    return new Date(Math.ceil(endsAt.getTime() / FIVE_MINUTES) * FIVE_MINUTES);
}

export function showtimeStatus(
    showtime: { startsAt: Date; endsAt: Date; cancelled: boolean; sold: number; capacity: number },
    now = new Date()
): ShowtimeStatus {
    if (showtime.cancelled) return 'cancelled';
    if (showtime.endsAt <= now) return 'finished';
    if (showtime.startsAt <= now) return 'running';
    if (showtime.sold >= showtime.capacity) return 'sold-out';
    if (showtime.capacity - showtime.sold < ALMOST_FULL_SEATS) return 'almost-full';
    return 'on-sale';
}
