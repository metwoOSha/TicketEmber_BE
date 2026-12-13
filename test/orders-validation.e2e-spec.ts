import { ConfigModule } from '@nestjs/config';
import { BullModule } from '@nestjs/bullmq';
import { Test, type TestingModule } from '@nestjs/testing';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { OrdersService } from '../src/modules/orders/orders.service.js';
import { appConfig, databaseConfig, fakepayConfig } from '../src/config/index.js';
import { PrismaModule } from '../src/prisma/prisma.module.js';
import { OrdersModule } from '../src/modules/orders/orders.module.js';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';

describe('OrdersService.create validation', () => {
    let moduleRef: TestingModule;
    let prisma: PrismaService;
    let ordersService: OrdersService;
    let userId: string;
    let movieId: number;
    let pastScreeningId: number;
    let futureScreeningId: number;
    let freeSeatIds: number[];

    beforeAll(async () => {
        if (!process.env['DATABASE_URL']?.includes('_test')) {
            throw new Error('Refusing to run: DATABASE_URL is not a test database');
        }

        moduleRef = await Test.createTestingModule({
            imports: [
                ConfigModule.forRoot({ isGlobal: true, load: [databaseConfig, appConfig, fakepayConfig] }),
                // OrdersModule has a queue worker, it needs Redis
                BullModule.forRoot({ connection: { url: process.env['REDIS_URL'] } }),
                PrismaModule,
                OrdersModule,
            ],
        }).compile();

        await moduleRef.init();

        prisma = moduleRef.get(PrismaService);
        ordersService = moduleRef.get(OrdersService);

        const user = await prisma.user.create({
            data: {
                email: `validation-${Date.now()}@test.local`,
                passwordHash: 'not-a-real-hash',
            },
        });
        userId = user.id;

        const hall = await prisma.hall.findFirstOrThrow({ where: { name: 'Small Hall' } });

        const movie = await prisma.movie.create({
            data: {
                tmdbId: 800000 + Math.floor(Math.random() * 100000),
                title: 'Validation Test Movie',
                runtimeMinutes: 90,
            },
        });
        movieId = movie.id;

        const startsAt = new Date(Date.now() - 60 * 60 * 1000);
        const endsAt = new Date(startsAt.getTime() + 2 * 60 * 60 * 1000);

        const screening = await prisma.screening.create({
            data: {
                movieId,
                hallId: hall.id,
                startsAt,
                endsAt,
                standardPrice: 15000,
                premiumPrice: 25000,
            },
        });
        pastScreeningId = screening.id;

        const futureStartsAt = new Date(Date.UTC(2030, 0, 1, 18));
        const future = await prisma.screening.create({
            data: {
                movieId,
                hallId: hall.id,
                startsAt: futureStartsAt,
                endsAt: new Date(futureStartsAt.getTime() + 2 * 60 * 60 * 1000),
                standardPrice: 15000,
                premiumPrice: 25000,
            },
        });
        futureScreeningId = future.id;

        const seats = await prisma.seat.findMany({ where: { hallId: hall.id }, take: 3, orderBy: { id: 'asc' } });
        await prisma.screeningSeat.createMany({
            data: seats.map((seat) => ({ screeningId: futureScreeningId, seatId: seat.id, price: 15000 })),
        });
        freeSeatIds = (await prisma.screeningSeat.findMany({ where: { screeningId: futureScreeningId }, orderBy: { id: 'asc' } })).map(
            (seat) => seat.id
        );
    });

    afterAll(async () => {
        await prisma.order.deleteMany({ where: { userId } });
        await prisma.screening.deleteMany({ where: { id: { in: [pastScreeningId, futureScreeningId] } } });
        await prisma.movie.delete({ where: { id: movieId } });
        await prisma.user.delete({ where: { id: userId } });
        await moduleRef.close();
    });

    it('throws NotFound when the screening does not exist', async () => {
        await expect(ordersService.create(userId, { screeningId: 999999, screeningSeatIds: [1] })).rejects.toBeInstanceOf(
            NotFoundException
        );
    });

    it('throws BadRequest when the screening has already started', async () => {
        await expect(ordersService.create(userId, { screeningId: pastScreeningId, screeningSeatIds: [1] })).rejects.toBeInstanceOf(
            BadRequestException
        );
    });

    it('allows only one unpaid order per user', async () => {
        const first = await ordersService.create(userId, { screeningId: futureScreeningId, screeningSeatIds: [freeSeatIds[0]] });

        const error = await ordersService
            .create(userId, { screeningId: futureScreeningId, screeningSeatIds: [freeSeatIds[1]] })
            .catch((e: unknown) => e);

        expect(error).toBeInstanceOf(ConflictException);
        expect((error as ConflictException).getResponse()).toMatchObject({ orderId: first.id });

        await ordersService.cancel(userId, first.id);

        await expect(
            ordersService.create(userId, { screeningId: futureScreeningId, screeningSeatIds: [freeSeatIds[1]] })
        ).resolves.toMatchObject({ status: 'pending' });
    });

    it('lets two parallel requests of one user create only one order', async () => {
        await prisma.order.updateMany({ where: { userId, status: 'PENDING' }, data: { status: 'CANCELLED' } });

        const results = await Promise.allSettled([
            ordersService.create(userId, { screeningId: futureScreeningId, screeningSeatIds: [freeSeatIds[0]] }),
            ordersService.create(userId, { screeningId: futureScreeningId, screeningSeatIds: [freeSeatIds[2]] }),
        ]);

        expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
        expect(results.find((r): r is PromiseRejectedResult => r.status === 'rejected')?.reason).toBeInstanceOf(ConflictException);
    });

    it('returns my unpaid order, or null when there is none or its hold ran out', async () => {
        await prisma.order.updateMany({ where: { userId, status: 'PENDING' }, data: { status: 'CANCELLED' } });
        await prisma.screeningSeat.updateMany({ where: { screeningId: futureScreeningId }, data: { status: 'FREE', heldUntil: null } });

        await expect(ordersService.findUnpaid(userId)).resolves.toEqual({ order: null });

        const created = await ordersService.create(userId, { screeningId: futureScreeningId, screeningSeatIds: [freeSeatIds[0]] });

        const { order } = await ordersService.findUnpaid(userId);
        expect(order?.id).toBe(created.id);
        expect(order?.seats).toHaveLength(1);

        await prisma.order.update({ where: { id: created.id }, data: { expiresAt: new Date(Date.now() - 1000) } });

        await expect(ordersService.findUnpaid(userId)).resolves.toEqual({ order: null });
    });

    it('returns my order by id, and 404 for an order of another user', async () => {
        const { order } = await ordersService.findUnpaid(userId);
        const mine = order ?? (await ordersService.create(userId, { screeningId: futureScreeningId, screeningSeatIds: [freeSeatIds[1]] }));

        await expect(ordersService.findOne(userId, mine.id)).resolves.toMatchObject({ id: mine.id });

        const stranger = await prisma.user.create({
            data: { email: `stranger-${Date.now()}@test.local`, passwordHash: 'not-a-real-hash' },
        });
        try {
            await expect(ordersService.findOne(stranger.id, mine.id)).rejects.toBeInstanceOf(NotFoundException);
        } finally {
            await prisma.user.delete({ where: { id: stranger.id } });
        }

        await expect(ordersService.findOne(userId, '00000000-0000-4000-8000-000000000000')).rejects.toBeInstanceOf(NotFoundException);
    });
});
