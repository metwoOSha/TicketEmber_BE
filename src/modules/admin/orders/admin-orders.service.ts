import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client.js';
import { OrderStatus } from '../../../generated/prisma/enums.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { ADMIN_ORDER_INCLUDE, toAdminOrder } from './admin-orders.mapper.js';
import { ORDER_FILTERS, type FindOrdersQueryDto, type OrderFilterStatus } from './dto/find-orders-query.dto.js';

const PAGE_SIZE = 20;

@Injectable()
export class AdminOrdersService {
    constructor(private readonly prismaService: PrismaService) {}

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
