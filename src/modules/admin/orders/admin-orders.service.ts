import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client.js';
import { OrderStatus } from '../../../generated/prisma/enums.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { OrdersService } from '../../orders/orders.service.js';
import { ADMIN_ORDER_INCLUDE, toAdminOrder } from './admin-orders.mapper.js';
import { cancelOrders } from './cancel-orders.js';
import { ORDER_FILTERS, type FindOrdersQueryDto, type OrderFilterStatus } from './dto/find-orders-query.dto.js';

const PAGE_SIZE = 20;
const EXPORT_LIMIT = 10_000;

@Injectable()
export class AdminOrdersService {
    constructor(
        private readonly prismaService: PrismaService,
        private readonly ordersService: OrdersService
    ) {}

    async findPage(query: FindOrdersQueryDto) {
        const search = this.searchWhere(query.q);
        const where: Prisma.OrderWhereInput = { AND: [search, this.statusWhere(query.status)] };

        const [items, total, counts] = await Promise.all([
            this.prismaService.order.findMany({
                where,
                include: ADMIN_ORDER_INCLUDE,
                orderBy: this.orderBy(query.sort),
                skip: (query.page - 1) * PAGE_SIZE,
                take: PAGE_SIZE,
            }),
            this.prismaService.order.count({ where }),
            this.countByStatus(search),
        ]);

        return {
            items: items.map(toAdminOrder),
            total,
            page: query.page,
            pages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
            counts,
        };
    }

    async findOne(id: string) {
        const order = await this.prismaService.order.findUnique({ where: { id }, include: ADMIN_ORDER_INCLUDE });

        if (!order) {
            throw new NotFoundException(`Order ${id} not found`);
        }

        return toAdminOrder(order);
    }

    /** Cancel a pending or paid order; a paid one is refunded */
    async cancel(id: string, actorId: string) {
        const order = await this.prismaService.order.findUnique({ where: { id }, include: { screening: { select: { endsAt: true } } } });

        if (!order) {
            throw new NotFoundException(`Order ${id} not found`);
        }

        if (order.screening.endsAt <= new Date()) {
            throw new ConflictException('The showtime is over, the order can not be cancelled');
        }

        const cancelled = await this.prismaService.$transaction((tx) => cancelOrders(tx, [id], actorId));

        if (cancelled === 0) {
            throw new ConflictException('Only pending or paid orders can be cancelled');
        }

        await this.ordersService.closePayments([id]);

        return await this.findOne(id);
    }

    async exportCsv(query: FindOrdersQueryDto): Promise<string> {
        const orders = await this.prismaService.order.findMany({
            where: { AND: [this.searchWhere(query.q), this.statusWhere(query.status)] },
            include: ADMIN_ORDER_INCLUDE,
            orderBy: this.orderBy(query.sort),
            take: EXPORT_LIMIT,
        });

        const header = ['Code', 'Status', 'Email', 'Movie', 'Starts at', 'Hall', 'Seats', 'Total, USD', 'Payment', 'Created at'];
        const rows = orders
            .map(toAdminOrder)
            .map((order) => [
                order.code,
                order.status,
                order.email,
                order.movieTitle,
                order.startsAt,
                order.hallName,
                order.seats.join(' '),
                (order.totalCents / 100).toFixed(2),
                order.payment,
                order.createdAt,
            ]);

        return [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n');
    }

    private searchWhere(q: string | undefined): Prisma.OrderWhereInput {
        const text = q?.trim();
        if (!text) return {};

        return {
            OR: [
                { code: { startsWith: text, mode: 'insensitive' } },
                { user: { email: { contains: text, mode: 'insensitive' } } },
                { screening: { movie: { title: { contains: text, mode: 'insensitive' } } } },
            ],
        };
    }

    /** Pending orders with a hold that ran out count as expired */
    private statusWhere(status: OrderFilterStatus, now = new Date()): Prisma.OrderWhereInput {
        switch (status) {
            case 'all':
                return {};
            case 'pending':
                return { status: OrderStatus.PENDING, expiresAt: { gt: now } };
            case 'expired':
                return { OR: [{ status: OrderStatus.EXPIRED }, { status: OrderStatus.PENDING, expiresAt: { lte: now } }] };
            default:
                return { status: status.toUpperCase() as OrderStatus };
        }
    }

    private orderBy(sort: 'created' | 'total'): Prisma.OrderOrderByWithRelationInput[] {
        return sort === 'total' ? [{ totalAmount: 'desc' }, { createdAt: 'desc' }] : [{ createdAt: 'desc' }];
    }

    private async countByStatus(search: Prisma.OrderWhereInput) {
        const now = new Date();
        const counts = await Promise.all(
            ORDER_FILTERS.map((status) => this.prismaService.order.count({ where: { AND: [search, this.statusWhere(status, now)] } }))
        );

        return Object.fromEntries(ORDER_FILTERS.map((status, index) => [status, counts[index]])) as Record<OrderFilterStatus, number>;
    }
}

/** Quote a CSV cell when needed; a leading =, +, - or @ is escaped so spreadsheets don't run it as a formula */
function csvCell(value: string): string {
    const safe = /^[=+\-@]/.test(value) ? `'${value}` : value;
    return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}
