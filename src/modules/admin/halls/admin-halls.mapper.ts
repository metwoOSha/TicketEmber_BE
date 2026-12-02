import type { Hall, Seat } from '../../../generated/prisma/client.js';
import { SeatType } from '../../../generated/prisma/enums.js';
import { rowName, seatOverrides, type HallLayout } from '../../../common/utils/hall-layout.js';
import { formatLabel } from '../../../common/utils/screening-format.js';

export const SEAT_KINDS = ['standard', 'premium', 'sofa', 'blocked'] as const;
export type SeatKind = (typeof SEAT_KINDS)[number];

export function seatKind(type: SeatType): SeatKind {
    return type.toLowerCase() as SeatKind;
}

export function seatType(kind: SeatKind): SeatType {
    return kind.toUpperCase() as SeatType;
}

export function hallLayout(hall: Hall): HallLayout {
    return { rows: hall.rows, cols: hall.cols, premiumRows: hall.premiumRows, sofaCount: hall.sofaCount };
}

export function toAdminHall(hall: Hall & { seats: Seat[] }, hasUpcomingShowtimes: boolean) {
    const layout = hallLayout(hall);
    const overrides = seatOverrides(layout, hall.seats);

    return {
        id: hall.id,
        name: hall.name,
        rows: hall.rows,
        cols: hall.cols,
        aisles: hall.aisles,
        premiumRows: hall.premiumRows.map(rowName),
        sofaRow: hall.sofaCount === null ? null : { count: hall.sofaCount, aisles: hall.sofaAisles },
        formats: hall.formats.map(formatLabel),
        overrides: Object.fromEntries(Object.entries(overrides).map(([id, type]) => [id, seatKind(type)])),
        /** Rows, columns and sofas are locked while the hall has showtimes ahead */
        hasUpcomingShowtimes,
    };
}
