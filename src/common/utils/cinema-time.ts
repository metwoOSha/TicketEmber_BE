/** The cinema works in Kyiv time: days, "today" and the showtime grid are counted in this zone. */
export const CINEMA_TIME_ZONE = 'Europe/Kyiv';

const offsetFormat = new Intl.DateTimeFormat('en-US', { timeZone: CINEMA_TIME_ZONE, timeZoneName: 'longOffset' });
const clockFormat = new Intl.DateTimeFormat('en-GB', { timeZone: CINEMA_TIME_ZONE, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const dateFormat = new Intl.DateTimeFormat('en-CA', { timeZone: CINEMA_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' });

/** Offset of cinema time from UTC at this moment, in minutes: "GMT+02:00" -> 120 */
function offsetMinutes(at: Date): number {
    const name = offsetFormat.formatToParts(at).find((part) => part.type === 'timeZoneName')?.value ?? '';
    const match = /GMT([+-])(\d{2}):(\d{2})/.exec(name);
    if (!match) return 0;

    const minutes = Number(match[2]) * 60 + Number(match[3]);
    return match[1] === '-' ? -minutes : minutes;
}

/** "2026-12-03" + "19:30" in cinema time -> the UTC moment */
export function cinemaTime(date: string, time = '00:00'): Date {
    const asUtc = new Date(`${date}T${time}:00.000Z`);
    const offset = offsetMinutes(new Date(asUtc.getTime() - offsetMinutes(asUtc) * 60_000));
    return new Date(asUtc.getTime() - offset * 60_000);
}

/** The cinema day of a moment: "2026-12-03" */
export function cinemaDate(at: Date): string {
    return dateFormat.format(at);
}

/** Cinema clock time of a moment: "19:30" */
export function cinemaClock(at: Date): string {
    return clockFormat.format(at);
}

export function addDays(date: string, days: number): string {
    const day = new Date(`${date}T00:00:00.000Z`);
    day.setUTCDate(day.getUTCDate() + days);
    return day.toISOString().slice(0, 10);
}

/** [start, end) of a cinema day in UTC */
export function cinemaDayRange(date: string): { from: Date; to: Date } {
    return { from: cinemaTime(date), to: cinemaTime(addDays(date, 1)) };
}
