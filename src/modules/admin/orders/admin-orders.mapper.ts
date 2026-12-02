import type { Prisma } from '../../../generated/prisma/client.js';
import { OrderEventType, OrderStatus, PaymentStatus, Role } from '../../../generated/prisma/enums.js';
import { seatId } from '../../../common/utils/hall-layout.js';

/** What an order needs to be shown in the back office */
export const ADMIN_ORDER_INCLUDE = {
    user: { select: { email: true } },
    screening: {
        select: { id: true, startsAt: true, movie: { select: { title: true } }, hall: { select: { name: true } } },
    },
    orderItems: { select: { screeningSeat: { select: { seat: { select: { row: true, number: true } } } } } },
    payments: { orderBy: { createdAt: 'desc' }, take: 1, select: { status: true, provider: true } },
    events: { orderBy: { createdAt: 'asc' }, select: { type: true, createdAt: true, actor: { select: { role: true } } } },
} satisfies Prisma.OrderInclude;

export type AdminOrderRow = Prisma.OrderGetPayload<{ include: typeof ADMIN_ORDER_INCLUDE }>;

const EVENT_TEXT: Record<OrderEventType, string> = {
    [OrderEventType.CREATED]: 'Order created, seats held',
    [OrderEventType.PAYMENT_FAILED]: 'Payment failed',
    [OrderEventType.PAID]: 'Paid',
    [OrderEventType.TICKETS_SENT]: 'Tickets sent by email',
    [OrderEventType.EXPIRED]: 'Hold expired, seats released',
    [OrderEventType.CANCELLED]: 'Cancelled',
    [OrderEventType.REFUNDED]: 'Refunded',
};

function paymentText(payment: AdminOrderRow['payments'][number] | undefined): string {
    if (!payment) return 'Not paid';

    switch (payment.status) {
        case PaymentStatus.SUCCEEDED:
            return `Paid (${payment.provider.toLowerCase()})`;
        case PaymentStatus.REFUNDED:
            return 'Refunded';
        case PaymentStatus.FAILED:
            return 'Payment failed';
        default:
            return 'Payment in progress';
    }
}

/** A pending order whose hold ran out is expired, even before a job marks it so */
export function orderStatus(order: { status: OrderStatus; expiresAt: Date }, now = new Date()) {
    if (order.status === OrderStatus.PENDING && order.expiresAt <= now) return 'expired';
    return order.status.toLowerCase();
}

export function toAdminOrder(order: AdminOrderRow) {
    return {
        id: order.id,
        code: order.code,
        status: orderStatus(order),
        email: order.user.email,
        showtimeId: order.screening.id,
        movieTitle: order.screening.movie.title,
        startsAt: order.screening.startsAt.toISOString(),
        hallName: order.screening.hall.name,
        seats: order.orderItems.map(({ screeningSeat: { seat } }) => seatId(seat.row, seat.number)),
        totalCents: order.totalAmount,
        createdAt: order.createdAt.toISOString(),
        expiresAt: order.expiresAt.toISOString(),
        payment: paymentText(order.payments[0]),
        events: order.events.map((event) => ({
            at: event.createdAt.toISOString(),
            type: event.type.toLowerCase(),
            text: event.actor?.role === Role.ADMIN ? `${EVENT_TEXT[event.type]} by admin` : EVENT_TEXT[event.type],
        })),
    };
}
