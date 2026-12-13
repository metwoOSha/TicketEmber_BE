import { ConflictException, NotFoundException } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { BullModule } from '@nestjs/bullmq';
import { Test, type TestingModule } from '@nestjs/testing';
import { vi } from 'vitest';
import { appConfig, databaseConfig, fakepayConfig } from '../src/config/index.js';
import type { Order } from '../src/generated/prisma/client.js';
import { OrdersModule } from '../src/modules/orders/orders.module.js';
import { OrdersService } from '../src/modules/orders/orders.service.js';
import { FakepayService } from '../src/modules/payments/fakepay.service.js';
import { MailQueue } from '../src/modules/mail/mail.queue.js';
import type { Mail } from '../src/modules/mail/mail.service.js';
import { PrismaModule } from '../src/prisma/prisma.module.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

const fakepay = {
    createPayment: vi.fn(async (order: Order) => ({
        id: `fp_${order.id}`,
        status: 'pending' as const,
        checkoutUrl: `https://fakepay.test/checkout/${order.id}`,
    })),
    expirePayment: vi.fn(async (id: string) => ({ id, status: 'expired' as const, checkoutUrl: '' })),
    refundPayment: vi.fn(async (id: string) => ({ id, status: 'refunded' as const, checkoutUrl: '' })),
};

const mailQueue = { add: vi.fn(async (_mail: Mail) => {}) };

describe('Paying an order through FakePay', () => {
    let moduleRef: TestingModule;
    let prisma: PrismaService;
    let ordersService: OrdersService;

    let movieId: number;
    let screeningId: number;
    let seatIds: number[];
    const userIds: string[] = [];

    async function newOrder(seats: number) {
        const user = await prisma.user.create({
            data: { email: `pay-${userIds.length}-${Date.now()}@test.local`, passwordHash: 'not-a-real-hash' },
        });
        userIds.push(user.id);

        const order = await ordersService.create(user.id, { screeningId, screeningSeatIds: seatIds.splice(0, seats) });
        return { userId: user.id, order };
    }

    async function seatsOf(orderId: string) {
        const items = await prisma.orderItem.findMany({ where: { orderId } });
        return prisma.screeningSeat.findMany({ where: { id: { in: items.map((item) => item.screeningSeatId) } } });
    }

    beforeAll(async () => {
        if (!process.env['DATABASE_URL']?.includes('_test')) {
            throw new Error('Refusing to run: DATABASE_URL is not a test database');
        }

        moduleRef = await Test.createTestingModule({
            imports: [
                ConfigModule.forRoot({ isGlobal: true, load: [databaseConfig, appConfig, fakepayConfig] }),
                BullModule.forRoot({ connection: { url: process.env['REDIS_URL'] } }),
                PrismaModule,
                OrdersModule,
            ],
        })
            .overrideProvider(FakepayService)
            .useValue(fakepay)
            .overrideProvider(MailQueue)
            .useValue(mailQueue)
            .compile();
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

        const seats = await prisma.seat.findMany({ where: { hallId: hall.id }, take: 16, orderBy: { id: 'asc' } });
        await prisma.screeningSeat.createMany({ data: seats.map((seat) => ({ screeningId, seatId: seat.id, price: 15000 })) });
        seatIds = (await prisma.screeningSeat.findMany({ where: { screeningId }, orderBy: { id: 'asc' } })).map((seat) => seat.id);
    });

    beforeEach(() => {
        vi.clearAllMocks();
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

    it('opens a FakePay checkout and keeps the seats held', async () => {
        const { userId, order } = await newOrder(2);

        const result = await ordersService.pay(userId, order.id);

        expect(result).toEqual({ status: 'pending', checkoutUrl: `https://fakepay.test/checkout/${order.id}` });
        expect(await prisma.payment.findMany({ where: { orderId: order.id } })).toMatchObject([
            { provider: 'FAKE', providerPaymentId: `fp_${order.id}`, status: 'PENDING', amount: order.totalCents },
        ]);
        expect((await seatsOf(order.id)).every((seat) => seat.status === 'HELD')).toBe(true);
    });

    it('opening the checkout twice reuses the same payment', async () => {
        const { userId, order } = await newOrder(1);

        await ordersService.pay(userId, order.id);
        await ordersService.pay(userId, order.id);

        expect(await prisma.payment.count({ where: { orderId: order.id } })).toBe(1);
    });

    it('the webhook sells the seats, issues tickets and logs PAID', async () => {
        const { userId, order } = await newOrder(2);
        await ordersService.pay(userId, order.id);

        await ordersService.markPaid(`fp_${order.id}`);

        expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe('PAID');
        expect((await seatsOf(order.id)).every((seat) => seat.status === 'SOLD' && seat.heldUntil === null)).toBe(true);
        expect(await prisma.payment.findMany({ where: { orderId: order.id } })).toMatchObject([{ status: 'SUCCEEDED' }]);

        const tickets = await prisma.ticket.findMany({ where: { orderId: order.id }, orderBy: { code: 'asc' } });
        expect(tickets.map((ticket) => ticket.code)).toEqual([`${order.code}-01`, `${order.code}-02`]);

        const events = await prisma.orderEvent.findMany({ where: { orderId: order.id }, orderBy: { id: 'asc' } });
        expect(events.map((event) => [event.type, event.actorId])).toEqual([
            ['CREATED', userId],
            ['PAID', null],
        ]);

        expect(mailQueue.add).toHaveBeenCalledTimes(1);
        const mail = mailQueue.add.mock.calls[0][0];
        expect(mail.to).toBe(order.email);
        expect(mail.subject).toBe('Your tickets for Pay Test Movie');
        expect(mail.text).toContain(`${order.code}-01`);
        expect(mail.text).toContain(`${order.code}-02`);
        expect(mail.text).toContain(`http://localhost:3000/tickets/${order.id}`);
    });

    it('a repeated webhook does not issue tickets twice', async () => {
        const { userId, order } = await newOrder(2);
        await ordersService.pay(userId, order.id);

        await Promise.all([ordersService.markPaid(`fp_${order.id}`), ordersService.markPaid(`fp_${order.id}`)]);
        await ordersService.markPaid(`fp_${order.id}`);

        expect(await prisma.ticket.count({ where: { orderId: order.id } })).toBe(2);
        expect(await prisma.orderEvent.count({ where: { orderId: order.id, type: 'PAID' } })).toBe(1);
        expect(mailQueue.add).toHaveBeenCalledTimes(1);
    });

    it('answers "paid" for a paid order without a new payment', async () => {
        const { userId, order } = await newOrder(1);
        await ordersService.pay(userId, order.id);
        await ordersService.markPaid(`fp_${order.id}`);
        fakepay.createPayment.mockClear();

        await expect(ordersService.pay(userId, order.id)).resolves.toEqual({ status: 'paid' });
        expect(fakepay.createPayment).not.toHaveBeenCalled();
    });

    it('marks an order with an expired hold as expired and does not open a checkout', async () => {
        const { userId, order } = await newOrder(1);
        await prisma.order.update({ where: { id: order.id }, data: { expiresAt: new Date(Date.now() - 1000) } });

        await expect(ordersService.pay(userId, order.id)).resolves.toEqual({ status: 'expired' });

        expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe('EXPIRED');
        expect(fakepay.createPayment).not.toHaveBeenCalled();
        expect(await prisma.orderEvent.count({ where: { orderId: order.id, type: 'EXPIRED', actorId: null } })).toBe(1);

        expect(mailQueue.add).toHaveBeenCalledTimes(1);
        const mail = mailQueue.add.mock.calls[0][0];
        expect(mail.subject).toBe('Your order for Pay Test Movie expired');
        expect(mail.text).toContain(`http://localhost:3000/seats/${screeningId}`);

        await expect(ordersService.pay(userId, order.id)).rejects.toBeInstanceOf(ConflictException);
    });

    it('refunds a payment that arrives after the hold expired', async () => {
        const { userId, order } = await newOrder(1);
        await ordersService.pay(userId, order.id);
        await prisma.order.update({ where: { id: order.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
        await ordersService.expire(order.id);

        await ordersService.markPaid(`fp_${order.id}`);

        expect(fakepay.refundPayment).toHaveBeenCalledWith(`fp_${order.id}`);
        expect(mailQueue.add.mock.calls.map(([mail]) => mail.subject)).toEqual(['Your order for Pay Test Movie expired']);
        expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe('EXPIRED');
        expect(await prisma.ticket.count({ where: { orderId: order.id } })).toBe(0);
    });

    it('cancelling closes the open checkout and frees the seats', async () => {
        const { userId, order } = await newOrder(1);
        await ordersService.pay(userId, order.id);

        await ordersService.cancel(userId, order.id);

        expect(mailQueue.add).not.toHaveBeenCalled();
        expect(fakepay.expirePayment).toHaveBeenCalledWith(`fp_${order.id}`);
        expect(await prisma.payment.findMany({ where: { orderId: order.id } })).toMatchObject([{ status: 'FAILED' }]);
        expect((await seatsOf(order.id)).every((seat) => seat.status === 'FREE')).toBe(true);
        await expect(ordersService.pay(userId, order.id)).rejects.toBeInstanceOf(ConflictException);
    });

    it('does not let another user pay the order', async () => {
        const { order } = await newOrder(1);
        const other = await newOrder(1);

        await expect(ordersService.pay(other.userId, order.id)).rejects.toBeInstanceOf(NotFoundException);
        expect(fakepay.createPayment).not.toHaveBeenCalled();
    });
});
