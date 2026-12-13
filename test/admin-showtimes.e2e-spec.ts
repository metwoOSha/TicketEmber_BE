import { ConflictException } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { BullModule } from '@nestjs/bullmq';
import { Test, type TestingModule } from '@nestjs/testing';
import { addDays, cinemaDate } from '../src/common/utils/cinema-time.js';
import { buildHallSeats } from '../src/common/utils/hall-layout.js';
import { appConfig, databaseConfig, fakepayConfig } from '../src/config/index.js';
import { AdminShowtimesModule } from '../src/modules/admin/showtimes/admin-showtimes.module.js';
import { AdminShowtimesService } from '../src/modules/admin/showtimes/admin-showtimes.service.js';
import { OrdersModule } from '../src/modules/orders/orders.module.js';
import { OrdersService } from '../src/modules/orders/orders.service.js';
import { PrismaModule } from '../src/prisma/prisma.module.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

describe('Admin showtimes', () => {
    let moduleRef: TestingModule;
    let prisma: PrismaService;
    let showtimes: AdminShowtimesService;
    let orders: OrdersService;

    let hallId: number;
    let movieId: number;
    let adminId: string;
    let userId: string;
    let buyerId: string;
    let showtimeId: number;

    const date = addDays(cinemaDate(new Date()), 3);
    const input = () => ({
        movieId,
        hallId,
        date,
        time: '12:00',
        format: '2D' as const,
        language: 'UA dub',
        standardCents: 10000,
        premiumCents: 20000,
    });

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
                AdminShowtimesModule,
                OrdersModule,
            ],
        }).compile();
        await moduleRef.init();

        prisma = moduleRef.get(PrismaService);
        showtimes = moduleRef.get(AdminShowtimesService);
        orders = moduleRef.get(OrdersService);

        const layout = { rows: 3, cols: 4, premiumRows: [2], sofaCount: null };
        const hall = await prisma.hall.create({
            data: { name: `Showtimes Test Hall ${Date.now()}`, rows: 3, cols: 4, premiumRows: [2] },
        });
        hallId = hall.id;
        await prisma.seat.createMany({
            data: buildHallSeats(layout, { A1: 'BLOCKED' }).map((seat) => ({ ...seat, hallId })),
        });

        const movie = await prisma.movie.create({ data: { title: 'Showtimes Test Movie', runtimeMinutes: 93 } });
        movieId = movie.id;

        const stamp = Date.now();
        adminId = (await prisma.user.create({ data: { email: `admin-${stamp}@test.local`, passwordHash: 'x', role: 'ADMIN' } })).id;
        userId = (await prisma.user.create({ data: { email: `guest-${stamp}@test.local`, passwordHash: 'x' } })).id;
        buyerId = (await prisma.user.create({ data: { email: `buyer-${stamp}@test.local`, passwordHash: 'x' } })).id;
    });

    afterAll(async () => {
        const screenings = await prisma.screening.findMany({ where: { hallId }, select: { id: true } });
        const screeningIds = screenings.map((screening) => screening.id);

        await prisma.payment.deleteMany({ where: { order: { screeningId: { in: screeningIds } } } });
        await prisma.order.deleteMany({ where: { screeningId: { in: screeningIds } } });
        await prisma.screening.deleteMany({ where: { id: { in: screeningIds } } });
        await prisma.hall.delete({ where: { id: hallId } });
        await prisma.movie.delete({ where: { id: movieId } });
        await prisma.user.deleteMany({ where: { id: { in: [adminId, userId, buyerId] } } });

        await moduleRef.close();
    });

    it('creates a showtime without blocked seats, premium rows at the premium price', async () => {
        const showtime = await showtimes.create(input());
        showtimeId = showtime.id;

        expect(showtime.capacity).toBe(11);
        expect(showtime.status).toBe('on-sale');
        expect(showtime.endsAt).toBe(new Date(new Date(showtime.startsAt).getTime() + 93 * 60_000).toISOString());

        const seats = await prisma.screeningSeat.findMany({ where: { screeningId: showtimeId }, include: { seat: true } });
        expect(seats.filter((s) => s.seat.row === 2).every((s) => s.price === 20000)).toBe(true);
        expect(seats.filter((s) => s.seat.row !== 2).every((s) => s.price === 10000)).toBe(true);
    });

    it('rejects an overlapping showtime and says when the hall is free', async () => {
        const error = await showtimes.create({ ...input(), time: '13:30' }).catch((e: unknown) => e);

        expect(error).toBeInstanceOf(ConflictException);
        expect((error as ConflictException).getResponse()).toMatchObject({
            movieTitle: 'Showtimes Test Movie',
            from: '12:00',
            to: '13:53',
            nextFree: '13:55',
        });

        await expect(showtimes.create({ ...input(), time: '13:55' })).resolves.toMatchObject({ status: 'on-sale' });
    });

    it('changes prices only of seats still on sale', async () => {
        const [held] = await prisma.screeningSeat.findMany({ where: { screeningId: showtimeId, seat: { row: 3 } }, take: 1 });
        await orders.create(userId, { screeningId: showtimeId, screeningSeatIds: [held.id] });

        const showtime = await showtimes.updatePrices(showtimeId, { standardCents: 12000, premiumCents: 24000 });

        expect(showtime.standardCents).toBe(12000);
        expect((await prisma.screeningSeat.findUniqueOrThrow({ where: { id: held.id } })).price).toBe(10000);
        expect(await prisma.screeningSeat.count({ where: { screeningId: showtimeId, price: 12000 } })).toBe(6);
        expect(await prisma.screeningSeat.count({ where: { screeningId: showtimeId, price: 24000 } })).toBe(4);
    });

    it('cancels a showtime: cancels pending orders, refunds paid ones and frees seats', async () => {
        const seats = await prisma.screeningSeat.findMany({ where: { screeningId: showtimeId, status: 'FREE' }, take: 2 });
        // Another user: the guest still has the unpaid order from the prices test
        const paid = await orders.create(buyerId, { screeningId: showtimeId, screeningSeatIds: seats.map((s) => s.id) });

        await prisma.order.update({ where: { id: paid.id }, data: { status: 'PAID' } });
        await prisma.screeningSeat.updateMany({ where: { id: { in: seats.map((s) => s.id) } }, data: { status: 'SOLD', heldUntil: null } });
        await prisma.payment.create({
            data: {
                orderId: paid.id,
                provider: 'FAKE',
                providerPaymentId: `test-${paid.id}`,
                status: 'SUCCEEDED',
                amount: paid.totalCents,
            },
        });

        const result = await showtimes.cancel(showtimeId, adminId);

        expect(result.cancelledOrders).toBe(2);
        expect(result.showtime.status).toBe('cancelled');
        expect(result.showtime.sold).toBe(0);
        expect(result.showtime.held).toEqual([]);
        expect(result.orders.every((order) => order.status === 'cancelled')).toBe(true);

        const paidOrder = result.orders.find((order) => order.id === paid.id)!;
        expect(paidOrder.payment).toBe('Refunded');
        expect(paidOrder.events.map((event) => event.type)).toEqual(['created', 'cancelled', 'refunded']);
        expect(paidOrder.events[1].text).toBe('Cancelled by admin');

        expect(await prisma.screeningSeat.count({ where: { screeningId: showtimeId, status: { not: 'FREE' } } })).toBe(0);
    });

    it('does not cancel twice or sell seats of a cancelled showtime', async () => {
        await expect(showtimes.cancel(showtimeId, adminId)).rejects.toBeInstanceOf(ConflictException);

        const [seat] = await prisma.screeningSeat.findMany({ where: { screeningId: showtimeId }, take: 1 });
        await expect(orders.create(userId, { screeningId: showtimeId, screeningSeatIds: [seat.id] })).rejects.toBeInstanceOf(
            ConflictException
        );
    });

    it('lets a new showtime take the time of a cancelled one', async () => {
        await expect(showtimes.create({ ...input(), time: '12:00' })).resolves.toMatchObject({ status: 'on-sale' });
    });
});
