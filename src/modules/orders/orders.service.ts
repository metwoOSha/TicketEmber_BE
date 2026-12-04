import { BadRequestException, ConflictException, Injectable, NotFoundException, OnApplicationBootstrap } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import { CreateOrderDto } from './dto/create-order.dto.js';
import { generateOrderCode } from '../../common/utils/order-code.js';
import { isUniqueViolation } from '../../common/utils/prisma-errors.js';
import { OrderEventType } from '../../generated/prisma/enums.js';
import { PayOrderDto } from './dto/pay-order.dto.js';
import { randomUUID } from 'node:crypto';
import { ticketCode } from '../../common/utils/ticket-code.js';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';

const HOLD_MINUTES = 15;
const CODE_ATTEMPTS = 3;

@Injectable()
export class OrdersService implements OnApplicationBootstrap {
    constructor(
        private readonly prismaService: PrismaService,
        @InjectQueue('orders') private readonly ordersQueue: Queue
    ) {}

    async onApplicationBootstrap() {
        if (process.env['NODE_ENV'] === 'test') {
            return;
        }

        await this.ordersQueue.upsertJobScheduler(
            'expire-overdue',
            { every: 60_000 },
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

                return order;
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
                include: { orderItems: true },
            });
        });
    }

    findAllByUser(userId: string) {
        return this.prismaService.order.findMany({
            where: { userId },
            orderBy: { createdAt: 'desc' },
            include: { orderItems: true },
        });
    }

    async findUnpaid(userId: string) {
        const order = await this.prismaService.order.findFirst({
            where: { userId, status: 'PENDING', expiresAt: { gt: new Date() } },
            include: { orderItems: true },
        });

        return { order };
    }

    async findOne(userId: string, orderId: string) {
        const order = await this.prismaService.order.findFirst({
            where: { id: orderId, userId },
            include: { orderItems: true },
        });

        if (!order) {
            throw new NotFoundException('Order not found');
        }

        return order;
    }

    async cancel(userId: string, orderId: string) {
        return this.prismaService.$transaction(async (tx) => {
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
                include: { orderItems: true },
            });
        });
    }

    async pay(userId: string, orderId: string, dto: PayOrderDto) {
        return this.prismaService.$transaction(async (tx) => {
            await tx.$queryRaw`SELECT id FROM orders WHERE id = ${orderId}::uuid FOR UPDATE`;

            const order = await tx.order.findFirst({
                where: { id: orderId, userId },
                include: { orderItems: true },
            });

            if (!order) {
                throw new NotFoundException('Order not found');
            }

            if (order.status === 'PAID') {
                return { status: 'paid' as const, order };
            }

            if (order.status !== 'PENDING') {
                throw new ConflictException(`Order is ${order.status.toLowerCase()} and can not be paid`);
            }

            if (order.expiresAt <= new Date()) {
                const expired = await tx.order.update({
                    where: { id: orderId },
                    data: {
                        status: 'EXPIRED',
                        events: { create: { type: OrderEventType.EXPIRED } },
                    },
                    include: { orderItems: true },
                });

                return { status: 'expired' as const, order: expired };
            }

            if (dto.simulateFail) {
                await tx.payment.create({
                    data: {
                        orderId,
                        provider: 'FAKE',
                        providerPaymentId: `fake_${randomUUID()}`,
                        status: 'FAILED',
                        amount: order.totalAmount,
                    },
                });

                await tx.orderEvent.create({
                    data: { orderId, type: OrderEventType.PAYMENT_FAILED },
                });

                return { status: 'declined' as const, order };
            }

            const seatIds = order.orderItems.map((item) => item.screeningSeatId);

            const sold = await tx.screeningSeat.updateMany({
                where: { id: { in: seatIds }, status: 'HELD' },
                data: { status: 'SOLD', heldUntil: null },
            });

            if (sold.count !== seatIds.length) {
                throw new ConflictException('Some seats are no longer held for this order');
            }

            await tx.payment.create({
                data: {
                    orderId,
                    provider: 'FAKE',
                    providerPaymentId: `fake_${randomUUID()}`,
                    status: 'SUCCEEDED',
                    amount: order.totalAmount,
                },
            });

            await tx.ticket.createMany({
                data: order.orderItems.map((item, index) => ({
                    orderId,
                    screeningSeatId: item.screeningSeatId,
                    code: ticketCode(order.code, index),
                })),
            });

            const paid = await tx.order.update({
                where: { id: orderId },
                data: {
                    status: 'PAID',
                    events: { create: { type: OrderEventType.PAID, actorId: userId } },
                },
                include: { orderItems: true },
            });

            return { status: 'paid' as const, order: paid };
        });
    }

    async expire(orderId: string) {
        await this.prismaService.$transaction(async (tx) => {
            await tx.$queryRaw`SELECT id FROM orders WHERE id = ${orderId}::uuid FOR UPDATE`;

            const order = await tx.order.findUnique({
                where: { id: orderId },
                include: { orderItems: true },
            });

            if (!order || order.status !== 'PENDING' || order.expiresAt > new Date()) {
                return;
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
        });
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
}
