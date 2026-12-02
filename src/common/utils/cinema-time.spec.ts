import { describe, expect, it } from 'vitest';
import { addDays, cinemaClock, cinemaDate, cinemaDayRange, cinemaTime } from './cinema-time.js';

describe('cinema time', () => {
    it('converts Kyiv time to UTC in winter and summer', () => {
        expect(cinemaTime('2026-12-03', '19:30').toISOString()).toBe('2026-12-03T17:30:00.000Z');
        expect(cinemaTime('2026-07-01', '19:30').toISOString()).toBe('2026-07-01T16:30:00.000Z');
    });

    it('gives the cinema day of a moment', () => {
        expect(cinemaDate(new Date('2026-12-03T22:30:00.000Z'))).toBe('2026-12-04');
        expect(cinemaDate(new Date('2026-12-03T21:59:00.000Z'))).toBe('2026-12-03');
        expect(cinemaClock(new Date('2026-12-03T22:05:00.000Z'))).toBe('00:05');
    });

    it('builds a day range and adds days across months', () => {
        expect(cinemaDayRange('2026-12-03')).toEqual({
            from: new Date('2026-12-02T22:00:00.000Z'),
            to: new Date('2026-12-03T22:00:00.000Z'),
        });
        expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    });
});
