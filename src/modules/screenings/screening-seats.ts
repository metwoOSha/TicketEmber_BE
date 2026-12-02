import type { Prisma } from '../../generated/prisma/client.js';
import { SeatType } from '../../generated/prisma/enums.js';

export type SeatPrices = { standardPrice: number; premiumPrice: number };

/** A seat for every hall seat except blocked ones. Premium seats and sofas cost the premium price. */
export async function createScreeningSeats(tx: Prisma.TransactionClient, screeningId: number, hallId: number, prices: SeatPrices) {
    const seats = await tx.seat.findMany({
        where: { hallId, type: { not: SeatType.BLOCKED } },
        select: { id: true, type: true },
    });

    await tx.screeningSeat.createMany({
        data: seats.map((seat) => ({
            screeningId,
            seatId: seat.id,
            price: seat.type === SeatType.STANDARD ? prices.standardPrice : prices.premiumPrice,
        })),
    });
}
