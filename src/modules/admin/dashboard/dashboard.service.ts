import { Injectable } from '@nestjs/common';
import { MovieStatus, OrderEventType, OrderStatus, ScreeningSeatStatus, ScreeningStatus } from '../../../generated/prisma/enums.js';
import { addDays, cinemaClock, cinemaDate, cinemaTime, CINEMA_TIME_ZONE } from '../../../common/utils/cinema-time.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { ADMIN_ORDER_INCLUDE, toAdminOrder } from '../orders/admin-orders.mapper.js';
import { AdminShowtimesService, type AdminShowtime } from '../showtimes/admin-showtimes.service.js';
import { occupancy, percentChange, periodDays } from './dashboard-math.js';
import type { Period } from './dto/dashboard-query.dto.js';

const RECENT_ORDERS = 5;
const ATTENTION_PER_KIND = 3;
/** "Coming soon" movies opening within this many days need showtimes */
const OPENS_SOON_DAYS = 14;

type AttentionItem = { id: string; level: 'warning' | 'problem' | 'info'; title: string; text: string; cta: string; href: string };

const dayMonth = new Intl.DateTimeFormat('en-GB', { timeZone: CINEMA_TIME_ZONE, day: 'numeric', month: 'short' });

@Injectable()
export class DashboardService {
    constructor(
        private readonly prismaService: PrismaService,
        private readonly adminShowtimesService: AdminShowtimesService
    ) {}

    async get(period: Period) {
        const now = new Date();
        const today = cinemaDate(now);
        const days = periodDays(period, today);
        const range = { gte: cinemaTime(days.from), lt: cinemaTime(days.to) };
        const previousRange = { gte: cinemaTime(days.previousFrom), lt: cinemaTime(days.from) };

        const [current, previous, seats, showtimesCount, awaitingPayment, showtimes, recentOrders] = await Promise.all([
            this.sales(range),
            this.sales(previousRange),
            this.seatCounts(range),
            this.prismaService.screening.count({ where: { status: ScreeningStatus.ACTIVE, startsAt: range } }),
            this.prismaService.order.count({ where: { status: OrderStatus.PENDING, expiresAt: { gt: now } } }),
            this.adminShowtimesService.findByDate(today),
            this.prismaService.order.findMany({ include: ADMIN_ORDER_INCLUDE, orderBy: { createdAt: 'desc' }, take: RECENT_ORDERS }),
        ]);

        return {
            revenueCents: current.revenue,
            revenueChange: percentChange(current.revenue, previous.revenue),
            ticketsSold: current.tickets,
            ticketsChange: percentChange(current.tickets, previous.tickets),
            occupancy: occupancy(seats.sold, seats.capacity),
            showtimesCount,
            awaitingPayment,
            showtimes,
            attention: await this.attention(showtimes, today, now),
            recentOrders: recentOrders.map(toAdminOrder),
        };
    }

    /** Paid orders made in a range: money and tickets */
    private async sales(createdAt: { gte: Date; lt: Date }) {
        const where = { status: OrderStatus.PAID, createdAt };
        const [orders, tickets] = await Promise.all([
            this.prismaService.order.aggregate({ where, _sum: { totalAmount: true } }),
            this.prismaService.orderItem.count({ where: { order: where } }),
        ]);

        return { revenue: orders._sum.totalAmount ?? 0, tickets };
    }

    /** Seats of active showtimes starting in a range: all and sold */
    private async seatCounts(startsAt: { gte: Date; lt: Date }) {
        const screening = { status: ScreeningStatus.ACTIVE, startsAt };
        const [capacity, sold] = await Promise.all([
            this.prismaService.screeningSeat.count({ where: { screening } }),
            this.prismaService.screeningSeat.count({ where: { screening, status: ScreeningSeatStatus.SOLD } }),
        ]);

        return { capacity, sold };
    }

    /** Things an admin should look at today */
    private async attention(showtimes: AdminShowtime[], today: string, now: Date): Promise<AttentionItem[]> {
        const tomorrow = addDays(today, 1);

        const [declined, soonMovies, tomorrowCount] = await Promise.all([
            this.prismaService.order.findMany({
                where: {
                    status: OrderStatus.PENDING,
                    expiresAt: { gt: now },
                    events: { some: { type: OrderEventType.PAYMENT_FAILED } },
                },
                select: { id: true, code: true },
                orderBy: { createdAt: 'desc' },
                take: ATTENTION_PER_KIND,
            }),
            this.prismaService.movie.findMany({
                where: { status: MovieStatus.SOON, opensAt: { lt: new Date(now.getTime() + OPENS_SOON_DAYS * 24 * 60 * 60_000) } },
                include: { _count: { select: { screenings: { where: { status: ScreeningStatus.ACTIVE, startsAt: { gt: now } } } } } },
                orderBy: { opensAt: 'asc' },
            }),
            this.prismaService.screening.count({
                where: { status: ScreeningStatus.ACTIVE, startsAt: { gte: cinemaTime(tomorrow), lt: cinemaTime(addDays(tomorrow, 1)) } },
            }),
        ]);

        const items: AttentionItem[] = [];

        if (tomorrowCount === 0) {
            items.push({
                id: 'no-showtimes-tomorrow',
                level: 'problem',
                title: 'No showtimes tomorrow',
                text: 'Nothing is on sale for tomorrow yet.',
                cta: 'Add showtimes',
                href: `/admin/showtimes?date=${tomorrow}`,
            });
        }

        for (const order of declined) {
            items.push({
                id: `declined-${order.id}`,
                level: 'problem',
                title: 'Payment declined',
                text: `Order ${order.code}. The seats stay held until its timer ends.`,
                cta: 'Open order',
                href: `/admin/orders?order=${order.id}`,
            });
        }

        for (const showtime of showtimes.filter((s) => s.status === 'almost-full').slice(0, ATTENTION_PER_KIND)) {
            items.push({
                id: `almost-full-${showtime.id}`,
                level: 'warning',
                title: `${showtime.movieTitle}, ${showtime.hallName} ${cinemaClock(new Date(showtime.startsAt))}`,
                text: `Only ${showtime.capacity - showtime.sold} seats left.`,
                cta: 'Open showtime',
                href: `/admin/showtimes/${showtime.id}`,
            });
        }

        for (const movie of soonMovies.slice(0, ATTENTION_PER_KIND)) {
            if (!movie.opensAt) continue;

            if (movie.opensAt <= now) {
                items.push({
                    id: `opened-${movie.id}`,
                    level: 'warning',
                    title: `${movie.title} is still "Coming soon"`,
                    text: `It opened on ${dayMonth.format(movie.opensAt)}. Move it to Now showing.`,
                    cta: 'Edit movie',
                    href: `/admin/movies/${movie.id}`,
                });
            } else if (movie._count.screenings === 0) {
                items.push({
                    id: `opens-${movie.id}`,
                    level: 'info',
                    title: `${movie.title} opens on ${dayMonth.format(movie.opensAt)}`,
                    text: 'It has no showtimes yet.',
                    cta: 'Add showtimes',
                    href: '/admin/showtimes',
                });
            }
        }

        return items;
    }
}
