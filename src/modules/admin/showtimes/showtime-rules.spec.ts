import { describe, expect, it } from 'vitest';
import { filmEndsAt, nextFreeStart, showtimeStatus } from './showtime-rules.js';

const at = (time: string) => new Date(`2026-12-03T${time}:00.000Z`);

describe('showtime rules', () => {
    it('rounds the next free start up to 5 minutes', () => {
        expect(nextFreeStart(at('18:42'))).toEqual(at('18:45'));
        expect(nextFreeStart(at('18:45'))).toEqual(at('18:45'));
        expect(nextFreeStart(new Date('2026-12-03T18:45:01.000Z'))).toEqual(at('18:50'));
    });

    it('takes cleaning time off the end', () => {
        expect(filmEndsAt(at('19:20'))).toEqual(at('19:00'));
    });

    describe('status', () => {
        const base = { startsAt: at('18:00'), endsAt: at('20:00'), cancelled: false, sold: 0, capacity: 100 };

        it('is cancelled before anything else', () => {
            expect(showtimeStatus({ ...base, cancelled: true }, at('21:00'))).toBe('cancelled');
        });

        it('follows the clock', () => {
            expect(showtimeStatus(base, at('20:00'))).toBe('finished');
            expect(showtimeStatus(base, at('18:00'))).toBe('running');
            expect(showtimeStatus(base, at('17:00'))).toBe('on-sale');
        });

        it('shows how full it is', () => {
            expect(showtimeStatus({ ...base, sold: 100 }, at('17:00'))).toBe('sold-out');
            expect(showtimeStatus({ ...base, sold: 91 }, at('17:00'))).toBe('almost-full');
            expect(showtimeStatus({ ...base, sold: 90 }, at('17:00'))).toBe('on-sale');
        });
    });
});
