import { Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client.js';
import { OrderStatus, ScreeningSeatStatus, ScreeningStatus } from '../../../generated/prisma/enums.js';
import { addDays, cinemaDate, cinemaDayRange, cinemaTime } from '../../../common/utils/cinema-time.js';
import { seatId } from '../../../common/utils/hall-layout.js';
import { formatLabel } from '../../../common/utils/screening-format.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { ADMIN_ORDER_INCLUDE, toAdminOrder } from '../orders/admin-orders.mapper.js';
import { filmEndsAt, showtimeStatus } from './showtime-rules.js';

const SHOWTIME_INCLUDE = {
    movie: { select: { title: true, tint: true } },
    hall: { select: { name: true } },
} satisfies Prisma.ScreeningInclude;

type ShowtimeRow = Prisma.ScreeningGetPayload<{ include: typeof SHOWTIME_INCLUDE }>;

export type AdminShowtime = Awaited<ReturnType<AdminShowtimesService['present']>>[number];

@Injectable()
export class AdminShowtimesService {
    constructor(private readonly prismaService: PrismaService) {}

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
