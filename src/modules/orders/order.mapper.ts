import type { Prisma } from '../../generated/prisma/client.js';
import { seatId } from '../../common/utils/hall-layout.js';
import { orderStatus } from '../admin/orders/admin-orders.mapper.js';

export const ORDER_INCLUDE = {
    screening: {
        select: {
            startsAt: true,
            endsAt: true,
            hall: { select: { name: true } },
            movie: { select: { id: true, title: true, tint: true } },
        },
    },
    orderItems: { include: { screeningSeat: { include: { seat: { select: { row: true, number: true } } } } } },
    tickets: { select: { code: true, screeningSeatId: true, usedAt: true } },
    user: { select: { email: true } },
} satisfies Prisma.OrderInclude;

export type OrderRow = Prisma.OrderGetPayload<{ include: typeof ORDER_INCLUDE }>;

export function toOrder(order: OrderRow) {
    const labels = new Map(
        order.orderItems.map((item) => [item.screeningSeatId, seatId(item.screeningSeat.seat.row, item.screeningSeat.seat.number)])
    );

    return {
        id: order.id,
        code: order.code,
        status: orderStatus(order),
        screeningId: order.screeningId,
        startsAt: order.screening.startsAt,
        endsAt: order.screening.endsAt,
        hall: order.screening.hall.name,
        movie: order.screening.movie,
        seats: [...labels.values()],
        totalCents: order.totalAmount,
        expiresAt: order.expiresAt,
        email: order.user.email,
        tickets: order.tickets.map((ticket) => ({
            code: ticket.code,
            seat: labels.get(ticket.screeningSeatId) ?? '',
            usedAt: ticket.usedAt,
        })),
    };
}
