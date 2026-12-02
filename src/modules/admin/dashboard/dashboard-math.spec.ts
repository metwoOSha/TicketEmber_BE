import { describe, expect, it } from 'vitest';
import { occupancy, percentChange, periodDays } from './dashboard-math.js';

describe('dashboard math', () => {
    it('counts periods back from today', () => {
        expect(periodDays('today', '2026-12-03')).toEqual({ from: '2026-12-03', to: '2026-12-04', previousFrom: '2026-12-02' });
        expect(periodDays('week', '2026-12-03')).toEqual({ from: '2026-11-27', to: '2026-12-04', previousFrom: '2026-11-20' });
    });

    it('gives the change in percent', () => {
        expect(percentChange(112, 100)).toBe(12);
        expect(percentChange(50, 100)).toBe(-50);
        expect(percentChange(5, 0)).toBe(100);
        expect(percentChange(0, 0)).toBe(0);
    });

    it('gives occupancy without dividing by zero', () => {
        expect(occupancy(1, 3)).toBe(33);
        expect(occupancy(0, 0)).toBe(0);
    });
});
