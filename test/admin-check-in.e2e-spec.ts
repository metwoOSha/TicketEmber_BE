import { ConflictException } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test, type TestingModule } from '@nestjs/testing';
import { generateOrderCode } from '../src/common/utils/order-code.js';
import { ticketCode } from '../src/common/utils/ticket-code.js';
import { databaseConfig } from '../src/config/index.js';
import { CheckInModule } from '../src/modules/admin/check-in/check-in.module.js';
import { CheckInService } from '../src/modules/admin/check-in/check-in.service.js';
import { PrismaModule } from '../src/prisma/prisma.module.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

describe('Admin check-in', () => {
    let moduleRef: TestingModule;
    let prisma: PrismaService;
    let checkIn: CheckInService;

    let movieId: number;
    let adminId: string;
    let screeningIds: number[];
    let paidCode: string;
    let pendingCode: string;

    beforeAll(async () => {
        if (!process.env['DATABASE_URL']?.includes('_test')) {
            throw new Error('Refusing to run: DATABASE_URL is not a test database');
        }

        moduleRef = await Test.createTestingModule({
            imports: [ConfigModule.forRoot({ isGlobal: true, load: [databaseConfig] }), PrismaModule, CheckInModule],
        }).compile();
        await moduleRef.init();

        prisma = moduleRef.get(PrismaService);
        checkIn = moduleRef.get(CheckInService);

        const hall = await prisma.hall.findFirstOrThrow({ where: { name: 'Large Hall' } });
        const seats = await prisma.seat.findMany({ where: { hallId: hall.id }, take: 2, orderBy: { id: 'asc' } });
        movieId = (await prisma.movie.create({ data: { title: 'Check-in Test Movie', runtimeMinutes: 100 } })).id;
        adminId = (await prisma.user.create({ data: { email: `door-${Date.now()}@test.local`, passwordHash: 'x', role: 'ADMIN' } })).id;

        // Two showtimes far in the past, so they don't block other tests
        const start = new Date(Date.UTC(2020, 0, 1, 18));
        screeningIds = [];
        for (const offset of [0, 1]) {
            const startsAt = new Date(start.getTime() + offset * 24 * 60 * 60_000);
            const screening = await prisma.screening.create({
                data: {
                    movieId,
                    hallId: hall.id,
                    startsAt,
                    endsAt: new Date(startsAt.getTime() + 120 * 60_000),
                    standardPrice: 100,
                    premiumPrice: 200,
                },
            });
            screeningIds.push(screening.id);
        }

        const makeOrder = async (status: 'PAID' | 'PENDING', seatIdOfHall: number) => {
            const seat = await prisma.screeningSeat.create({
                data: { screeningId: screeningIds[0], seatId: seatIdOfHall, price: 100, status: status === 'PAID' ? 'SOLD' : 'HELD' },
            });
            const code = generateOrderCode();
            const order = await prisma.order.create({
                data: { code, userId: adminId, screeningId: screeningIds[0], status, totalAmount: 100, expiresAt: new Date() },
            });
            await prisma.ticket.create({ data: { orderId: order.id, screeningSeatId: seat.id, code: ticketCode(code, 0) } });
            return ticketCode(code, 0);
        };

        paidCode = await makeOrder('PAID', seats[0].id);
        pendingCode = await makeOrder('PENDING', seats[1].id);
    });

    afterAll(async () => {
        await prisma.checkInScan.deleteMany({ where: { screeningId: { in: screeningIds } } });
        await prisma.ticket.deleteMany({ where: { order: { screeningId: { in: screeningIds } } } });
        await prisma.order.deleteMany({ where: { screeningId: { in: screeningIds } } });
        await prisma.screening.deleteMany({ where: { id: { in: screeningIds } } });
        await prisma.movie.delete({ where: { id: movieId } });
        await prisma.user.delete({ where: { id: adminId } });

        await moduleRef.close();
    });

    it('tells what is wrong with a ticket', async () => {
        await expect(checkIn.check('NOPE-01', screeningIds[0], adminId)).resolves.toMatchObject({ result: 'not-found' });
        await expect(checkIn.check(pendingCode, screeningIds[0], adminId)).resolves.toMatchObject({ result: 'unpaid' });
        await expect(checkIn.check(paidCode, screeningIds[1], adminId)).resolves.toMatchObject({ result: 'wrong-showtime' });
        await expect(checkIn.check(` ${paidCode.toLowerCase()} `, screeningIds[0], adminId)).resolves.toMatchObject({
            result: 'valid',
            seat: 'A1',
            movieTitle: 'Check-in Test Movie',
        });
    });

    it('lets a ticket in only once when two people admit it at the same time', async () => {
        const results = await Promise.allSettled(Array.from({ length: 5 }, () => checkIn.admit(paidCode, screeningIds[0], adminId)));

        const admitted = results.filter((r) => r.status === 'fulfilled');
        const rejected = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected');

        expect(admitted).toHaveLength(1);
        expect(rejected.every((r) => r.reason instanceof ConflictException)).toBe(true);

        const ticket = await prisma.ticket.findUniqueOrThrow({ where: { code: paidCode } });
        expect(ticket.usedAt).not.toBeNull();

        await expect(checkIn.check(paidCode, screeningIds[0], adminId)).resolves.toMatchObject({ result: 'used' });
    });

    it('logs scans, newest first, with the admit marked as checked-in', async () => {
        const scans = await checkIn.lastScans(screeningIds[0]);

        expect(scans[0]).toMatchObject({ ticketId: paidCode, result: 'used' });
        expect(scans.filter((scan) => scan.result === 'checked-in')).toHaveLength(1);
        expect(scans.map((scan) => scan.result)).toContain('not-found');
    });
});
