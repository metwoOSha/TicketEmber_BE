import { addDays } from '../../../common/utils/cinema-time.js';
import type { Period } from './dto/dashboard-query.dto.js';

const PERIOD_DAYS: Record<Period, number> = { today: 1, week: 7, month: 30 };

/** Cinema days of a period ending today, and the same number of days before it: { from, to, previousFrom } */
export function periodDays(period: Period, today: string) {
    const days = PERIOD_DAYS[period];
    const from = addDays(today, 1 - days);

    return { from, to: addDays(today, 1), previousFrom: addDays(from, -days) };
}

/** Change from the previous period, in whole percent */
export function percentChange(current: number, previous: number): number {
    if (previous === 0) return current === 0 ? 0 : 100;
    return Math.round(((current - previous) / previous) * 100);
}

/** Share of seats sold, in whole percent */
export function occupancy(sold: number, capacity: number): number {
    return capacity === 0 ? 0 : Math.round((sold / capacity) * 100);
}
