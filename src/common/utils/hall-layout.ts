import { SeatType } from '../../generated/prisma/enums.js';

const ROW_NAMES = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

export const MAX_ROWS = ROW_NAMES.length;

export type HallLayout = {
    rows: number;
    cols: number;
    /** Row numbers, 1-based */
    premiumRows: number[];
    /** Sofas in the last row, null for no sofa row */
    sofaCount: number | null;
};

export type LayoutSeat = { row: number; number: number; type: SeatType };

/** Row 1 -> "A" */
export function rowName(row: number): string {
    return ROW_NAMES[row - 1];
}

/** "A" -> 1, unknown -> null */
export function rowNumber(name: string): number | null {
    const index = ROW_NAMES.indexOf(name.toUpperCase());
    return index === -1 ? null : index + 1;
}

/** "C7" -> { row: 3, number: 7 } */
export function parseSeatId(id: string): { row: number; number: number } | null {
    const match = /^([A-Z])(\d+)$/i.exec(id);
    if (!match) return null;

    const row = rowNumber(match[1]);
    return row ? { row, number: Number(match[2]) } : null;
}

export function seatId(row: number, number: number): string {
    return `${rowName(row)}${number}`;
}

/** The type a seat gets from the layout alone, before hand-painted overrides */
export function baseSeatType(layout: HallLayout, row: number): SeatType {
    if (layout.sofaCount !== null && row === layout.rows) return SeatType.SOFA;
    return layout.premiumRows.includes(row) ? SeatType.PREMIUM : SeatType.STANDARD;
}

/** Seats in a row: sofas in the sofa row, columns in the others */
export function seatsInRow(layout: HallLayout, row: number): number {
    if (row < 1 || row > layout.rows) return 0;
    return layout.sofaCount !== null && row === layout.rows ? layout.sofaCount : layout.cols;
}

/** All seats of a hall. Overrides ("C7" -> BLOCKED) win over the layout, seats outside the hall are ignored. */
export function buildHallSeats(layout: HallLayout, overrides: Record<string, SeatType> = {}): LayoutSeat[] {
    const seats: LayoutSeat[] = [];

    for (let row = 1; row <= layout.rows; row++) {
        for (let number = 1; number <= seatsInRow(layout, row); number++) {
            const type = overrides[seatId(row, number)] ?? baseSeatType(layout, row);
            seats.push({ row, number, type });
        }
    }

    return seats;
}

/** Seats whose type differs from the layout, as the admin sends them: { C7: BLOCKED } */
export function seatOverrides(layout: HallLayout, seats: LayoutSeat[]): Record<string, SeatType> {
    const overrides: Record<string, SeatType> = {};

    for (const seat of seats) {
        // Seats left outside the layout (kept for old showtimes) are not part of the hall
        if (seat.number > seatsInRow(layout, seat.row)) continue;

        if (seat.type !== baseSeatType(layout, seat.row)) {
            overrides[seatId(seat.row, seat.number)] = seat.type;
        }
    }

    return overrides;
}
