import { ScreeningFormat } from '../../generated/prisma/enums.js';
import { cinemaTime } from '../../common/utils/cinema-time.js';
import { CLEANING_MINUTES } from '../admin/showtimes/showtime-rules.js';

const FIRST_START = '10:00';
const LAST_START = '22:00';
const STEP_MINUTES = 15;
const MINUTE_MS = 60_000;

export const FORMAT_PRICES: Record<ScreeningFormat, { standard: number; premium: number }> = {
    [ScreeningFormat.TWO_D]: { standard: 1000, premium: 1500 },
    [ScreeningFormat.THREE_D]: { standard: 1300, premium: 1800 },
    [ScreeningFormat.IMAX]: { standard: 1600, premium: 2200 },
};

export type ScheduleHall = { id: number; formats: ScreeningFormat[] };
export type ScheduleMovie = { id: number; runtimeMinutes: number };
export type PlannedShowtime = { movieId: number; hallId: number; format: ScreeningFormat; startsAt: Date; endsAt: Date };

function roundUp(date: Date) {
    const step = STEP_MINUTES * MINUTE_MS;
    return new Date(Math.ceil(date.getTime() / step) * step);
}

export function scheduleDay(day: string, halls: ScheduleHall[], movies: ScheduleMovie[], offset: number): PlannedShowtime[] {
    if (movies.length === 0) return [];

    const lastStart = cinemaTime(day, LAST_START);
    const planned: PlannedShowtime[] = [];

    halls.forEach((hall, hallIndex) => {
        const format = hall.formats.at(-1) ?? ScreeningFormat.TWO_D;
        let startsAt = cinemaTime(day, FIRST_START);
        let turn = hallIndex + offset;

        while (startsAt <= lastStart) {
            const movie = movies[turn % movies.length];
            const endsAt = new Date(startsAt.getTime() + (movie.runtimeMinutes + CLEANING_MINUTES) * MINUTE_MS);

            planned.push({ movieId: movie.id, hallId: hall.id, format, startsAt, endsAt });

            startsAt = roundUp(endsAt);
            turn += 1;
        }
    });

    return planned;
}