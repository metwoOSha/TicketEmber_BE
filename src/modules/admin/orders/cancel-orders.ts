import type { Prisma } from '../../../generated/prisma/client.js';
import { OrderEventType, OrderStatus, PaymentStatus, ScreeningSeatStatus } from '../../../generated/prisma/enums.js';

/**
 * Cancel pending and paid orders inside a transaction: paid ones are refunded, their seats go back on sale.
 * Orders in other statuses are skipped. Returns how many orders were cancelled.
 */
export async function cancelOrders(tx: Prisma.TransactionClient, orderIds: string[], actorId: string | null): Promise<number> {
    const orders = await tx.order.findMany({
        where: { id: { in: orderIds }, status: { in: [OrderStatus.PENDING, OrderStatus.PAID] } },
        select: { id: true, status: true, expiresAt: true, orderItems: { select: { screeningSeatId: true } } },
    });

    if (orders.length === 0) return 0;

    const now = new Date();
    const paid = orders.filter((order) => order.status === OrderStatus.PAID);
    // An expired hold may already belong to another order, so only live holds are released
    const liveHolds = orders.filter((order) => order.status === OrderStatus.PENDING && order.expiresAt > now);
    const seatIds = (list: typeof orders) => list.flatMap((order) => order.orderItems.map((item) => item.screeningSeatId));

    await tx.order.updateMany({
        where: { id: { in: orders.map((order) => order.id) } },
        data: { status: OrderStatus.CANCELLED },
    });

    await tx.screeningSeat.updateMany({
        where: { id: { in: seatIds(paid) }, status: ScreeningSeatStatus.SOLD },
        data: { status: ScreeningSeatStatus.FREE, heldUntil: null },
    });

    await tx.screeningSeat.updateMany({
        where: { id: { in: seatIds(liveHolds) }, status: ScreeningSeatStatus.HELD },
        data: { status: ScreeningSeatStatus.FREE, heldUntil: null },
    });

    await tx.payment.updateMany({
        where: { orderId: { in: paid.map((order) => order.id) }, status: PaymentStatus.SUCCEEDED },
        data: { status: PaymentStatus.REFUNDED },
    });

    await tx.orderEvent.createMany({
        data: [
            ...orders.map((order) => ({ orderId: order.id, type: OrderEventType.CANCELLED, actorId })),
            ...paid.map((order) => ({ orderId: order.id, type: OrderEventType.REFUNDED, actorId })),
        ],
    });

    return orders.length;
}
