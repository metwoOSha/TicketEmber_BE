import { describe, expect, it } from 'vitest';
import { SeatType } from '../../generated/prisma/enums.js';
import { buildHallSeats, parseSeatId, rowName, seatOverrides, type HallLayout } from './hall-layout.js';

const layout: HallLayout = { rows: 4, cols: 5, premiumRows: [2], sofaCount: 2 };

describe('hall layout', () => {
    it('builds standard, premium and sofa rows', () => {
        const seats = buildHallSeats(layout);

        expect(seats).toHaveLength(3 * 5 + 2);
        expect(seats.filter((s) => s.row === 1).every((s) => s.type === SeatType.STANDARD)).toBe(true);
        expect(seats.filter((s) => s.row === 2).every((s) => s.type === SeatType.PREMIUM)).toBe(true);
        expect(seats.filter((s) => s.row === 4)).toEqual([
            { row: 4, number: 1, type: SeatType.SOFA },
            { row: 4, number: 2, type: SeatType.SOFA },
        ]);
    });

    it('has no sofa row when sofaCount is null', () => {
        const seats = buildHallSeats({ ...layout, sofaCount: null });

        expect(seats).toHaveLength(4 * 5);
        expect(seats.some((s) => s.type === SeatType.SOFA)).toBe(false);
    });

    it('applies overrides and ignores seats outside the hall', () => {
        const seats = buildHallSeats(layout, { A3: SeatType.BLOCKED, Z9: SeatType.BLOCKED });

        expect(seats.find((s) => s.row === 1 && s.number === 3)?.type).toBe(SeatType.BLOCKED);
        expect(seats.filter((s) => s.type === SeatType.BLOCKED)).toHaveLength(1);
    });

    it('gets the overrides back from seats', () => {
        const overrides = { A3: SeatType.BLOCKED, C1: SeatType.PREMIUM };

        expect(seatOverrides(layout, buildHallSeats(layout, overrides))).toEqual(overrides);
    });

    it('skips seats outside the layout when reading overrides', () => {
        const seats = [...buildHallSeats(layout), { row: 1, number: 9, type: SeatType.BLOCKED }];

        expect(seatOverrides(layout, seats)).toEqual({});
    });

    it('parses seat ids', () => {
        expect(rowName(3)).toBe('C');
        expect(parseSeatId('c12')).toEqual({ row: 3, number: 12 });
        expect(parseSeatId('12')).toBeNull();
    });
});
