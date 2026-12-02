import { Injectable, NotFoundException } from '@nestjs/common';
import { ScreeningStatus } from '../../../generated/prisma/enums.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { toAdminHall } from './admin-halls.mapper.js';

@Injectable()
export class AdminHallsService {
    constructor(private readonly prismaService: PrismaService) {}

    async findAll() {
        const halls = await this.prismaService.hall.findMany({ orderBy: { id: 'asc' }, include: { seats: true } });
        const busy = await this.hallsWithUpcomingShowtimes();

        return halls.map((hall) => toAdminHall(hall, busy.has(hall.id)));
    }

    async findOne(id: number) {
        const hall = await this.prismaService.hall.findUnique({ where: { id }, include: { seats: true } });

        if (!hall) {
            throw new NotFoundException(`Hall ${id} not found`);
        }

        const busy = await this.hallsWithUpcomingShowtimes(id);
        return toAdminHall(hall, busy.has(id));
    }

    private async hallsWithUpcomingShowtimes(hallId?: number): Promise<Set<number>> {
        const rows = await this.prismaService.screening.findMany({
            where: { hallId, status: ScreeningStatus.ACTIVE, endsAt: { gt: new Date() } },
            select: { hallId: true },
            distinct: ['hallId'],
        });

        return new Set(rows.map((row) => row.hallId));
    }
}
