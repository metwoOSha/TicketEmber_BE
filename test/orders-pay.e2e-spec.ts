import { ConflictException, NotFoundException } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { BullModule } from '@nestjs/bullmq';
import { Test, type TestingModule } from '@nestjs/testing';
import { databaseConfig } from '../src/config/index.js';
import { OrdersModule } from '../src/modules/orders/orders.module.js';
import { OrdersService } from '../src/modules/orders/orders.service.js';
import { PrismaModule } from '../src/prisma/prisma.module.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

describe('OrdersService.pay', () => {
    let moduleRef: TestingModule;
    let prisma: PrismaService;
    let ordersService: OrdersService;

    let movieId: number;
    let screeningId: number;
    let seatIds: number[];
    const userIds: string[] = [];

    /** A new user with an order for the next free seats. Every test needs its own: one unpaid order per user. */
    async function newOrder(seats: number) {
        const user = await prisma.user.create({
            data: { email: `pay-${userIds.length}-${Date.now()}@test.local`, passwordHash: 'not-a-real-hash' },
        });
        userIds.push(user.id);

        const order = await ordersService.create(user.id, { screeningId, screeningSeatIds: seatIds.splice(0, seats) });
        return { userId: user.id, order };
    }

    beforeAll(async () => {
        if (!process.env['DATABASE_URL']?.includes('_test')) {
            throw new Error('Refusing to run: DATABASE_URL is not a test database');
        }

        moduleRef = await Test.createTestingModule({
            imports: [
                ConfigModule.forRoot({ isGlobal: true, load: [databaseConfig] }),
                // OrdersModule has a queue worker, it needs Redis
                BullModule.forRoot({ connection: { url: process.env['REDIS_URL'] } }),
                PrismaModule,
                OrdersModule,
            ],
        }).compile();
        await moduleRef.init();

        prisma = moduleRef.get(PrismaService);
        ordersService = moduleRef.get(OrdersService);

        const hall = await prisma.hall.findFirstOrThrow({ where: { name: 'Large Hall' } });
        movieId = (await prisma.movie.create({ data: { title: 'Pay Test Movie', runtimeMinutes: 100 } })).id;

        const startsAt = new Date(Date.UTC(2031, 5, 1, 18));
        const screening = await prisma.screening.create({
            data: {
                movieId,
                hallId: hall.id,
                startsAt,
                endsAt: new Date(startsAt.getTime() + 2 * 60 * 60 * 1000),
                standardPrice: 15000,
                premiumPrice: 25000,
            },
        });
        screeningId = screening.id;

        const seats = await prisma.seat.findMany({ where: { hallId: hall.id }, take: 12, orderBy: { id: 'asc' } });
        await prisma.screeningSeat.createMany({ data: seats.map((seat) => ({ screeningId, seatId: seat.id, price: 15000 })) });
        seatIds = (await prisma.screeningSeat.findMany({ where: { screeningId }, orderBy: { id: 'asc' } })).map((seat) => seat.id);
    });

    afterAll(async () => {
        await prisma.ticket.deleteMany({ where: { order: { screeningId } } });
        await prisma.payment.deleteMany({ where: { order: { screeningId } } });
        await prisma.order.deleteMany({ where: { screeningId } });
        await prisma.screening.delete({ where: { id: screeningId } });
        await prisma.movie.delete({ where: { id: movieId } });
        await prisma.user.deleteMany({ where: { id: { in: userIds } } });

        await moduleRef.close();
    });

    it('pays an order: sells seats, saves the payment, issues tickets and logs PAID', async () => {
        const { userId, order } = await newOrder(2);

        const result = await ordersService.pay(userId, order.id, {});

        expect(result.status).toBe('paid');
        expect(result.order.status).toBe('PAID');

        const seats = await prisma.screeningSeat.findMany({ where: { id: { in: order.orderItems.map((i) => i.screeningSeatId) } } });
        expect(seats.every((seat) => seat.status === 'SOLD' && seat.heldUntil === null)).toBe(true);

        const payments = await prisma.payment.findMany({ where: { orderId: order.id } });
        expect(payments).toMatchObject([{ status: 'SUCCEEDED', provider: 'FAKE', amount: order.totalAmount }]);

        const tickets = await prisma.ticket.findMany({ where: { orderId: order.id }, orderBy: { code: 'asc' } });
        expect(tickets.map((ticket) => ticket.code)).toEqual([`${order.code}-01`, `${order.code}-02`]);

        const events = await prisma.orderEvent.findMany({ where: { orderId: order.id }, orderBy: { id: 'asc' } });
        expect(events.map((event) => [event.type, event.actorId])).toEqual([
            ['CREATED', userId],
            ['PAID', userId],
        ]);
    });

    it('answers "paid" again for a paid order without a second payment or tickets', async () => {
        const { userId, order } = await newOrder(1);

        await ordersService.pay(userId, order.id, {});
        const again = await ordersService.pay(userId, order.id, {});

        expect(again.status).toBe('paid');
        expect(await prisma.payment.count({ where: { orderId: order.id } })).toBe(1);
        expect(await prisma.ticket.count({ where: { orderId: order.id } })).toBe(1);
    });

    it('pays only once when "Pay" is clicked twice at the same time', async () => {
        const { userId, order } = await newOrder(2);

        const results = await Promise.all([ordersService.pay(userId, order.id, {}), ordersService.pay(userId, order.id, {})]);

        expect(results.map((result) => result.status)).toEqual(['paid', 'paid']);
        expect(await prisma.payment.count({ where: { orderId: order.id } })).toBe(1);
        expect(await prisma.ticket.count({ where: { orderId: order.id } })).toBe(2);
    });

    it('keeps the order and its seats when the card is declined, and lets the user try again', async () => {
        const { userId, order } = await newOrder(1);

        const declined = await ordersService.pay(userId, order.id, { simulateFail: true });

        expect(declined.status).toBe('declined');
        expect(declined.order.status).toBe('PENDING');
        expect((await prisma.screeningSeat.findUniqueOrThrow({ where: { id: order.orderItems[0].screeningSeatId } })).status).toBe('HELD');
        expect(await prisma.payment.findMany({ where: { orderId: order.id } })).toMatchObject([{ status: 'FAILED' }]);
        expect(await prisma.orderEvent.count({ where: { orderId: order.id, type: 'PAYMENT_FAILED', actorId: null } })).toBe(1);

        await expect(ordersService.pay(userId, order.id, {})).resolves.toMatchObject({ status: 'paid' });
    });

    it('marks an order with an expired hold as expired and does not take money', async () => {
        const { userId, order } = await newOrder(1);
        await prisma.order.update({ where: { id: order.id }, data: { expiresAt: new Date(Date.now() - 1000) } });

        const result = await ordersService.pay(userId, order.id, {});

        expect(result.status).toBe('expired');
        expect(result.order.status).toBe('EXPIRED');
        expect(await prisma.payment.count({ where: { orderId: order.id } })).toBe(0);
        expect(await prisma.orderEvent.count({ where: { orderId: order.id, type: 'EXPIRED', actorId: null } })).toBe(1);

        await expect(ordersService.pay(userId, order.id, {})).rejects.toBeInstanceOf(ConflictException);
    });

    it('does not pay a cancelled order or an order of another user', async () => {
        const { userId, order } = await newOrder(1);
        const other = await newOrder(1);

        await expect(ordersService.pay(other.userId, order.id, {})).rejects.toBeInstanceOf(NotFoundException);

        await ordersService.cancel(userId, order.id);
        await expect(ordersService.pay(userId, order.id, {})).rejects.toBeInstanceOf(ConflictException);
    });
});
