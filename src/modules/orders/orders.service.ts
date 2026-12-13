import {
    BadRequestException,
    ConflictException,
    Inject,
    Injectable,
    Logger,
    NotFoundException,
    OnApplicationBootstrap,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import { CreateOrderDto } from './dto/create-order.dto.js';
import { generateOrderCode } from '../../common/utils/order-code.js';
import { isUniqueViolation } from '../../common/utils/prisma-errors.js';
import { OrderEventType } from '../../generated/prisma/enums.js';
import { ticketCode } from '../../common/utils/ticket-code.js';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { FakepayService } from '../payments/fakepay.service.js';
import { cancelOrders } from '../admin/orders/cancel-orders.js';
import { MailQueue } from '../mail/mail.queue.js';
import { type AppConfig, appConfig } from '../../config/index.js';
import { expiredEmail, type OrderEmail, ticketsEmail } from './order-emails.js';
import { ORDER_INCLUDE, toOrder } from './order.mapper.js';

const HOLD_MINUTES = 15;
const CODE_ATTEMPTS = 3;

@Injectable()
export class OrdersService implements OnApplicationBootstrap {
    constructor(
        private readonly prismaService: PrismaService,
        @InjectQueue('orders') private readonly ordersQueue: Queue,
        private readonly fakepayService: FakepayService,
        private readonly mailQueue: MailQueue,
        @Inject(appConfig.KEY) private readonly app: AppConfig
    ) {}

    private readonly logger = new Logger(OrdersService.name);

    async onApplicationBootstrap() {
        if (process.env['NODE_ENV'] === 'test') {
            return;
        }

        await this.ordersQueue.upsertJobScheduler(
            'expire-overdue',
            { every: 60 * 60_000 },
            { name: 'expire-overdue', opts: { removeOnComplete: true, removeOnFail: 100 } }
        );
    }

    async create(userId: string, dto: CreateOrderDto) {
        for (let attempt = 1; ; attempt++) {
            try {
                const order = await this.createOnce(userId, dto, generateOrderCode());

                await this.ordersQueue.add(
                    'expire-order',
                    { orderId: order.id },
                    { delay: HOLD_MINUTES * 60_000, jobId: `expire-${order.id}`, removeOnComplete: true }
                );

                return toOrder(order);
            } catch (error) {
                if (isUniqueViolation(error) && attempt < CODE_ATTEMPTS) {
                    continue;
                }
                throw error;
            }
        }
    }

    private createOnce(userId: string, dto: CreateOrderDto, code: string) {
        return this.prismaService.$transaction(async (tx) => {
            await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId}::uuid FOR UPDATE`;

            const unpaid = await tx.order.findFirst({
                where: { userId, status: 'PENDING', expiresAt: { gt: new Date() } },
                select: { id: true },
            });

            if (unpaid) {
                throw new ConflictException({ message: 'You already have an unpaid order', orderId: unpaid.id });
            }

            const screening = await tx.screening.findUnique({ where: { id: dto.screeningId } });

            if (!screening) {
                throw new NotFoundException('The screening not found');
            }

            if (screening.status === 'CANCELLED') {
                throw new ConflictException('Screening was cancelled');
            }

            if (screening.startsAt <= new Date()) {
                throw new BadRequestException('Screening already started');
            }

            const now = new Date();
            const heldUntil = new Date(now.getTime() + HOLD_MINUTES * 60 * 1000);

            const result = await tx.screeningSeat.updateMany({
                where: {
                    id: { in: dto.screeningSeatIds },
                    screeningId: dto.screeningId,
                    OR: [{ status: 'FREE' }, { status: 'HELD', heldUntil: { lt: now } }],
                },
                data: { status: 'HELD', heldUntil },
            });

            if (result.count !== dto.screeningSeatIds.length) {
                throw new ConflictException('Some seats are already taken');
            }

            const seats = await tx.screeningSeat.findMany({
                where: { id: { in: dto.screeningSeatIds } },
                select: { id: true, price: true },
            });

            const totalAmount = seats.reduce((sum, seat) => sum + seat.price, 0);

            return tx.order.create({
                data: {
                    code,
                    userId,
                    screeningId: dto.screeningId,
                    totalAmount,
                    expiresAt: heldUntil,
                    orderItems: {
                        create: seats.map((seat) => ({
                            screeningSeatId: seat.id,
                            price: seat.price,
                        })),
                    },
                    events: {
                        create: { type: OrderEventType.CREATED, actorId: userId },
                    },
                },
                include: ORDER_INCLUDE,
            });
        });
    }

    async findAllByUser(userId: string) {
        const orders = await this.prismaService.order.findMany({
            where: { userId },
            orderBy: { createdAt: 'desc' },
            include: ORDER_INCLUDE,
        });

        return orders.map(toOrder);
    }

    async findUnpaid(userId: string) {
        const order = await this.prismaService.order.findFirst({
            where: { userId, status: 'PENDING', expiresAt: { gt: new Date() } },
            include: ORDER_INCLUDE,
        });

        return { order: order ? toOrder(order) : null };
    }

    async findOne(userId: string, orderId: string) {
        const order = await this.prismaService.order.findFirst({
            where: { id: orderId, userId },
            include: ORDER_INCLUDE,
        });

        if (!order) {
            throw new NotFoundException('Order not found');
        }

        return toOrder(order);
    }

    async cancel(userId: string, orderId: string) {
        const cancelled = await this.prismaService.$transaction(async (tx) => {
            const order = await tx.order.findFirst({
                where: { id: orderId, userId },
                include: { orderItems: true },
            });

            if (!order) {
                throw new NotFoundException('Order not found');
            }

            const updated = await tx.order.updateMany({
                where: { id: orderId, status: 'PENDING' },
                data: { status: 'CANCELLED' },
            });

            if (updated.count === 0) {
                throw new ConflictException('Only pending orders can be cancelled');
            }

            await tx.orderEvent.create({
                data: { orderId, type: OrderEventType.CANCELLED, actorId: userId },
            });

            if (order.expiresAt > new Date()) {
                await tx.screeningSeat.updateMany({
                    where: { id: { in: order.orderItems.map((item) => item.screeningSeatId) }, status: 'HELD' },
                    data: { status: 'FREE', heldUntil: null },
                });
            }

            return tx.order.findUniqueOrThrow({
                where: { id: orderId },
                include: ORDER_INCLUDE,
            });
        });

        await this.closePayments([orderId]);

        return toOrder(cancelled);
    }

    async closePayments(orderIds: string[]) {
        const payments = await this.prismaService.payment.findMany({
            where: { orderId: { in: orderIds }, provider: 'FAKE', status: { in: ['PENDING', 'REFUNDED'] } },
        });

        for (const payment of payments) {
            try {
                if (payment.status === 'PENDING') {
                    await this.fakepayService.expirePayment(payment.providerPaymentId);
                    await this.prismaService.payment.update({ where: { id: payment.id }, data: { status: 'FAILED' } });
                } else {
                    await this.fakepayService.refundPayment(payment.providerPaymentId);
                }
            } catch (error) {
                this.logger.warn(`Could not close FakePay payment ${payment.providerPaymentId}: ${String(error)}`);
            }
        }
    }

    async pay(userId: string, orderId: string) {
        const order = await this.prismaService.order.findFirst({
            where: { id: orderId, userId },
            include: { orderItems: true },
        });

        if (!order) {
            throw new NotFoundException('Order not found');
        }

        if (order.status === 'PAID') {
            return { status: 'paid' as const };
        }

        if (order.status !== 'PENDING') {
            throw new ConflictException(`Order is ${order.status.toLowerCase()} and can not be paid`);
        }

        if (order.expiresAt <= new Date()) {
            await this.expire(order.id);
            return { status: 'expired' as const };
        }

        const payment = await this.fakepayService.createPayment(order, order.orderItems.length);

        await this.prismaService.payment.upsert({
            where: { provider_providerPaymentId: { provider: 'FAKE', providerPaymentId: payment.id } },
            create: { orderId: order.id, provider: 'FAKE', providerPaymentId: payment.id, amount: order.totalAmount },
            update: {},
        });

        return { status: 'pending' as const, checkoutUrl: payment.checkoutUrl };
    }

    async expire(orderId: string) {
        const expired = await this.prismaService.$transaction(async (tx) => {
            await tx.$queryRaw`SELECT id FROM orders WHERE id = ${orderId}::uuid FOR UPDATE`;

            const order = await tx.order.findUnique({
                where: { id: orderId },
                include: { orderItems: true },
            });

            if (!order || order.status !== 'PENDING' || order.expiresAt > new Date()) {
                return false;
            }

            await tx.order.update({
                where: { id: orderId },
                data: {
                    status: 'EXPIRED',
                    events: { create: { type: OrderEventType.EXPIRED } },
                },
            });

            await tx.screeningSeat.updateMany({
                where: {
                    id: { in: order.orderItems.map((item) => item.screeningSeatId) },
                    status: 'HELD',
                    heldUntil: { lte: new Date() },
                },
                data: { status: 'FREE', heldUntil: null },
            });

            return true;
        });

        if (expired) {
            await this.sendOrderEmail(orderId, 'expired');
        }
    }

    async expireOverdue() {
        const overdue = await this.prismaService.order.findMany({
            where: { status: 'PENDING', expiresAt: { lte: new Date() } },
            select: { id: true },
            take: 100,
        });

        for (const order of overdue) {
            await this.expire(order.id);
        }

        return overdue.length;
    }

    async markPaid(providerPaymentId: string) {
        const { late, paid } = await this.prismaService.$transaction(async (tx) => {
            const payment = await tx.payment.findUnique({
                where: { provider_providerPaymentId: { provider: 'FAKE', providerPaymentId } },
            });

            if (!payment) {
                throw new NotFoundException('Payment not found');
            }

            await tx.$queryRaw`SELECT id FROM orders WHERE id = ${payment.orderId}::uuid FOR UPDATE`;

            const order = await tx.order.findUniqueOrThrow({
                where: { id: payment.orderId },
                include: { orderItems: true },
            });

            if (order.status === 'PAID' || payment.status === 'REFUNDED') {
                return { late: false };
            }

            await tx.payment.update({ where: { id: payment.id }, data: { status: 'SUCCEEDED' } });

            const seatIds = order.orderItems.map((item) => item.screeningSeatId);

            const ours =
                order.status === 'PENDING'
                    ? await tx.screeningSeat.count({
                          where: { id: { in: seatIds }, status: 'HELD', heldUntil: order.expiresAt },
                      })
                    : 0;

            if (ours !== seatIds.length) {
                return { late: true };
            }

            const sold = await tx.screeningSeat.updateMany({
                where: { id: { in: seatIds }, status: 'HELD', heldUntil: order.expiresAt },
                data: { status: 'SOLD', heldUntil: null },
            });

            if (sold.count !== seatIds.length) {
                throw new ConflictException('Some seats were taken while paying');
            }

            await tx.ticket.createMany({
                data: order.orderItems.map((item, index) => ({
                    orderId: order.id,
                    screeningSeatId: item.screeningSeatId,
                    code: ticketCode(order.code, index),
                })),
            });

            await tx.order.update({
                where: { id: order.id },
                data: { status: 'PAID', events: { create: { type: OrderEventType.PAID } } },
            });

            return { late: false, paid: order.id };
        });

        if (late) {
            await this.fakepayService.refundPayment(providerPaymentId);
        }

        if (paid) {
            await this.sendOrderEmail(paid, 'tickets');
        }
    }

    async markRefunded(providerPaymentId: string) {
        await this.prismaService.$transaction(async (tx) => {
            const payment = await tx.payment.findUnique({
                where: { provider_providerPaymentId: { provider: 'FAKE', providerPaymentId } },
            });

            if (!payment || payment.status === 'REFUNDED') {
                return;
            }

            await tx.$queryRaw`SELECT id FROM orders WHERE id = ${payment.orderId}::uuid FOR UPDATE`;

            const order = await tx.order.findUniqueOrThrow({ where: { id: payment.orderId } });

            if (order.status === 'PAID') {
                await cancelOrders(tx, [order.id], null);
                return;
            }

            await tx.payment.update({ where: { id: payment.id }, data: { status: 'REFUNDED' } });
            await tx.orderEvent.create({ data: { orderId: order.id, type: OrderEventType.REFUNDED } });
        });
    }

    private async sendOrderEmail(orderId: string, kind: 'tickets' | 'expired') {
        try {
            const order = await this.prismaService.order.findUniqueOrThrow({
                where: { id: orderId },
                include: {
                    user: { select: { email: true } },
                    screening: {
                        select: { startsAt: true, hall: { select: { name: true } }, movie: { select: { title: true } } },
                    },
                    orderItems: { select: { screeningSeat: { select: { seat: { select: { row: true, number: true } } } } } },
                    tickets: {
                        select: { code: true, screeningSeat: { select: { seat: { select: { row: true, number: true } } } } },
                        orderBy: { code: 'asc' },
                    },
                },
            });

            const email: OrderEmail = {
                code: order.code,
                email: order.user.email,
                movieTitle: order.screening.movie.title,
                startsAt: order.screening.startsAt,
                hall: order.screening.hall.name,
                totalCents: order.totalAmount,
                seats: order.orderItems.map((item) => item.screeningSeat.seat),
                tickets: order.tickets.map((ticket) => ({ code: ticket.code, ...ticket.screeningSeat.seat })),
            };

            const mail =
                kind === 'tickets'
                    ? ticketsEmail(email, {
                          tickets: `${this.app.frontendUrl}/tickets/${order.id}`,
                          qr: (code) => `${this.app.publicUrl}/tickets/${code}/qr.png`,
                      })
                    : expiredEmail(email, `${this.app.frontendUrl}/seats/${order.screeningId}`);

            await this.mailQueue.add(mail);
        } catch (error) {
            this.logger.warn(`Could not queue the ${kind} email for order ${orderId}: ${String(error)}`);
        }
    }
}
