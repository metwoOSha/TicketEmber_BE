import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client.js';
import { MovieStatus, OrderStatus, ScreeningSeatStatus, ScreeningStatus, SeatType } from '../../../generated/prisma/enums.js';
import { addDays, cinemaClock, cinemaDate, cinemaDayRange, cinemaTime } from '../../../common/utils/cinema-time.js';
import { seatId } from '../../../common/utils/hall-layout.js';
import { formatFromLabel, formatLabel } from '../../../common/utils/screening-format.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { OrdersService } from '../../orders/orders.service.js';
import { createScreeningSeats } from '../../screenings/screening-seats.js';
import { ADMIN_ORDER_INCLUDE, toAdminOrder } from '../orders/admin-orders.mapper.js';
import { cancelOrders } from '../orders/cancel-orders.js';
import type { CreateShowtimeDto, ShowtimePricesDto } from './dto/showtime.dto.js';
import { CLEANING_MINUTES, filmEndsAt, nextFreeStart, showtimeStatus } from './showtime-rules.js';

const SHOWTIME_INCLUDE = {
    movie: { select: { title: true, tint: true } },
    hall: { select: { name: true } },
} satisfies Prisma.ScreeningInclude;

type ShowtimeRow = Prisma.ScreeningGetPayload<{ include: typeof SHOWTIME_INCLUDE }>;

export type AdminShowtime = Awaited<ReturnType<AdminShowtimesService['present']>>[number];

@Injectable()
export class AdminShowtimesService {
    constructor(
        private readonly prismaService: PrismaService,
        private readonly ordersService: OrdersService
    ) {}

    async findByDate(date: string) {
        const { from, to } = cinemaDayRange(date);
        const showtimes = await this.prismaService.screening.findMany({
            where: { startsAt: { gte: from, lt: to } },
            include: SHOWTIME_INCLUDE,
            orderBy: { startsAt: 'asc' },
        });

        return await this.present(showtimes);
    }

    /** Active showtimes per cinema day: { "2026-12-05": 12 } */
    async countByDay(from: string, days: number) {
        const showtimes = await this.prismaService.screening.findMany({
            where: { status: ScreeningStatus.ACTIVE, startsAt: { gte: cinemaTime(from), lt: cinemaTime(addDays(from, days)) } },
            select: { startsAt: true },
        });

        const counts: Record<string, number> = {};
        for (let day = 0; day < days; day++) counts[addDays(from, day)] = 0;
        for (const showtime of showtimes) counts[cinemaDate(showtime.startsAt)] += 1;

        return counts;
    }

    async findOne(id: number) {
        const showtime = await this.getShowtime(id);
        const orders = await this.prismaService.order.findMany({
            where: { screeningId: id },
            include: ADMIN_ORDER_INCLUDE,
            orderBy: { createdAt: 'desc' },
        });

        const [presented] = await this.present([showtime]);
        return { showtime: presented, orders: orders.map(toAdminOrder) };
    }

    async create(dto: CreateShowtimeDto) {
        const [movie, hall] = await Promise.all([
            this.prismaService.movie.findUnique({ where: { id: dto.movieId } }),
            this.prismaService.hall.findUnique({ where: { id: dto.hallId } }),
        ]);

        if (!movie) throw new NotFoundException(`Movie ${dto.movieId} not found`);
        if (!hall) throw new NotFoundException(`Hall ${dto.hallId} not found`);

        if (movie.status === MovieStatus.ARCHIVED) {
            throw new BadRequestException(`${movie.title} is archived`);
        }

        const format = formatFromLabel(dto.format);
        if (!hall.formats.includes(format)) {
            throw new BadRequestException(`${hall.name} can not show ${dto.format}`);
        }

        const startsAt = cinemaTime(dto.date, dto.time);
        if (startsAt <= new Date()) {
            throw new BadRequestException('Showtime must start in the future');
        }

        const endsAt = new Date(startsAt.getTime() + (movie.runtimeMinutes + CLEANING_MINUTES) * 60_000);

        const clash = await this.prismaService.screening.findFirst({
            where: { hallId: hall.id, status: ScreeningStatus.ACTIVE, startsAt: { lt: endsAt }, endsAt: { gt: startsAt } },
            include: { movie: { select: { title: true } } },
            orderBy: { endsAt: 'desc' },
        });

        if (clash) {
            // The body tells the form what is in the way and when the hall is free again
            throw new ConflictException({
                message: `Overlaps ${clash.movie.title} in ${hall.name}`,
                movieTitle: clash.movie.title,
                from: cinemaClock(clash.startsAt),
                to: cinemaClock(clash.endsAt),
                nextFree: cinemaClock(nextFreeStart(clash.endsAt)),
            });
        }

        const prices = { standardPrice: dto.standardCents, premiumPrice: dto.premiumCents };

        const created = await this.prismaService.$transaction(async (tx) => {
            const screening = await tx.screening.create({
                data: { movieId: movie.id, hallId: hall.id, startsAt, endsAt, format, language: dto.language, ...prices },
                include: SHOWTIME_INCLUDE,
            });
            await createScreeningSeats(tx, screening.id, hall.id, prices);
            return screening;
        });

        const [presented] = await this.present([created]);
        return presented;
    }

    /** New prices for seats still on sale. Held and sold seats keep the price they were booked at. */
    async updatePrices(id: number, dto: ShowtimePricesDto) {
        const showtime = await this.getShowtime(id);

        if (showtime.status === ScreeningStatus.CANCELLED || showtime.startsAt <= new Date()) {
            throw new ConflictException('Prices can change only before the showtime starts');
        }

        const now = new Date();
        const onSale: Prisma.ScreeningSeatWhereInput = {
            screeningId: id,
            OR: [{ status: ScreeningSeatStatus.FREE }, { status: ScreeningSeatStatus.HELD, heldUntil: { lte: now } }],
        };

        await this.prismaService.$transaction([
            this.prismaService.screening.update({
                where: { id },
                data: { standardPrice: dto.standardCents, premiumPrice: dto.premiumCents },
            }),
            this.prismaService.screeningSeat.updateMany({
                where: { ...onSale, seat: { type: SeatType.STANDARD } },
                data: { price: dto.standardCents },
            }),
            this.prismaService.screeningSeat.updateMany({
                where: { ...onSale, seat: { type: { not: SeatType.STANDARD } } },
                data: { price: dto.premiumCents },
            }),
        ]);

        return (await this.findOne(id)).showtime;
    }

    /** Cancel a showtime: every pending order is cancelled, every paid one refunded */
    async cancel(id: number, actorId: string) {
        const showtime = await this.getShowtime(id);

        if (showtime.endsAt <= new Date()) {
            throw new ConflictException('Showtime is already over');
        }

        const { orderIds, cancelledOrders } = await this.prismaService.$transaction(async (tx) => {
            const updated = await tx.screening.updateMany({
                where: { id, status: ScreeningStatus.ACTIVE },
                data: { status: ScreeningStatus.CANCELLED },
            });

            if (updated.count === 0) {
                throw new ConflictException('Showtime is already cancelled');
            }

            const orders = await tx.order.findMany({
                where: { screeningId: id, status: { in: [OrderStatus.PENDING, OrderStatus.PAID] } },
                select: { id: true },
            });

            const ids = orders.map((order) => order.id);

            return { orderIds: ids, cancelledOrders: await cancelOrders(tx, ids, actorId) };
        });

        await this.ordersService.closePayments(orderIds);

        return { ...(await this.findOne(id)), cancelledOrders };
    }

    /** Copy all showtimes of one day to another at the same times. Ones that overlap or can't be created are skipped. */
    async copyDay(from: string, to: string) {
        if (from === to) {
            throw new BadRequestException('Pick two different days');
        }

        const { from: dayStart, to: dayEnd } = cinemaDayRange(from);
        const source = await this.prismaService.screening.findMany({
            where: { status: ScreeningStatus.ACTIVE, startsAt: { gte: dayStart, lt: dayEnd } },
            include: SHOWTIME_INCLUDE,
            orderBy: { startsAt: 'asc' },
        });

        const created: AdminShowtime[] = [];
        const skipped: { movieTitle: string; hallName: string; time: string; reason: string }[] = [];

        for (const showtime of source) {
            const time = cinemaClock(showtime.startsAt);

            try {
                created.push(
                    await this.create({
                        movieId: showtime.movieId,
                        hallId: showtime.hallId,
                        date: to,
                        time,
                        format: formatLabel(showtime.format),
                        language: showtime.language,
                        standardCents: showtime.standardPrice,
                        premiumCents: showtime.premiumPrice,
                    })
                );
            } catch (error) {
                if (!(error instanceof ConflictException || error instanceof BadRequestException)) throw error;

                const response = error.getResponse();
                const reason = typeof response === 'object' && 'message' in response ? String(response.message) : error.message;
                skipped.push({ movieTitle: showtime.movie.title, hallName: showtime.hall.name, time, reason });
            }
        }

        return { created, skipped };
    }

    private async getShowtime(id: number): Promise<ShowtimeRow> {
        const showtime = await this.prismaService.screening.findUnique({ where: { id }, include: SHOWTIME_INCLUDE });

        if (!showtime) {
            throw new NotFoundException(`Showtime ${id} not found`);
        }

        return showtime;
    }

    /** Showtimes with seats sold, held and taken, paid orders, revenue and guests inside */
    async present(showtimes: ShowtimeRow[]) {
        const ids = showtimes.map((showtime) => showtime.id);
        const now = new Date();

        const [seats, paid] = await Promise.all([
            this.prismaService.screeningSeat.findMany({
                where: { screeningId: { in: ids } },
                select: {
                    screeningId: true,
                    status: true,
                    heldUntil: true,
                    seat: { select: { row: true, number: true } },
                    ticket: { select: { usedAt: true } },
                },
            }),
            this.prismaService.order.groupBy({
                by: ['screeningId'],
                where: { screeningId: { in: ids }, status: OrderStatus.PAID },
                _count: { _all: true },
                _sum: { totalAmount: true },
            }),
        ]);

        return showtimes.map((showtime) => {
            const own = seats.filter((seat) => seat.screeningId === showtime.id);
            const taken = own.filter((seat) => seat.status === ScreeningSeatStatus.SOLD);
            const held = own.filter((seat) => seat.status === ScreeningSeatStatus.HELD && seat.heldUntil !== null && seat.heldUntil > now);
            const orders = paid.find((row) => row.screeningId === showtime.id);
            const sold = taken.length;
            const capacity = own.length;

            return {
                id: showtime.id,
                movieId: showtime.movieId,
                movieTitle: showtime.movie.title,
                tint: showtime.movie.tint,
                startsAt: showtime.startsAt.toISOString(),
                endsAt: filmEndsAt(showtime.endsAt).toISOString(),
                hallId: showtime.hallId,
                hallName: showtime.hall.name,
                format: formatLabel(showtime.format),
                language: showtime.language,
                sold,
                capacity,
                status: showtimeStatus(
                    {
                        startsAt: showtime.startsAt,
                        endsAt: showtime.endsAt,
                        cancelled: showtime.status === ScreeningStatus.CANCELLED,
                        sold,
                        capacity,
                    },
                    now
                ),
                standardCents: showtime.standardPrice,
                premiumCents: showtime.premiumPrice,
                paidOrders: orders?._count._all ?? 0,
                revenueCents: orders?._sum.totalAmount ?? 0,
                inside: taken.filter((seat) => seat.ticket?.usedAt).length,
                held: held.map(({ seat }) => seatId(seat.row, seat.number)),
                taken: taken.map(({ seat }) => seatId(seat.row, seat.number)),
            };
        });
    }
}
