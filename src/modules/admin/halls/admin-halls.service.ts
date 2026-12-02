import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client.js';
import { ScreeningStatus, SeatType } from '../../../generated/prisma/enums.js';
import { buildHallSeats, parseSeatId, rowNumber, seatId, type HallLayout } from '../../../common/utils/hall-layout.js';
import { formatFromLabel } from '../../../common/utils/screening-format.js';
import { isUniqueViolation } from '../../../common/utils/prisma-errors.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { SEAT_KINDS, hallLayout, seatType, toAdminHall } from './admin-halls.mapper.js';
import type { SaveHallDto } from './dto/save-hall.dto.js';

type Tx = Prisma.TransactionClient;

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

    async create(dto: SaveHallDto) {
        const { layout, overrides, data } = this.parse(dto);

        const hall = await this.saveUnique(dto.name, () =>
            this.prismaService.$transaction(async (tx) => {
                const created = await tx.hall.create({ data });
                await tx.seat.createMany({
                    data: buildHallSeats(layout, overrides).map((seat) => ({ ...seat, hallId: created.id })),
                });
                return created;
            })
        );

        return await this.findOne(hall.id);
    }

    /**
     * Seat types can change any time and only affect new showtimes (old ones keep their prices).
     * Rows, columns and sofas can't change while the hall has showtimes ahead.
     */
    async update(id: number, dto: SaveHallDto) {
        const hall = await this.prismaService.hall.findUnique({ where: { id } });

        if (!hall) {
            throw new NotFoundException(`Hall ${id} not found`);
        }

        const { layout, overrides, data } = this.parse(dto);
        const current = hallLayout(hall);
        const geometryChanged = layout.rows !== current.rows || layout.cols !== current.cols || layout.sofaCount !== current.sofaCount;

        if (geometryChanged && (await this.hallsWithUpcomingShowtimes(id)).has(id)) {
            throw new ConflictException('Hall has upcoming showtimes: rows, columns and sofas can not change. Seat types still can.');
        }

        await this.saveUnique(dto.name, () =>
            this.prismaService.$transaction(async (tx) => {
                await tx.hall.update({ where: { id }, data });
                await this.syncSeats(tx, id, layout, overrides);
            })
        );

        return await this.findOne(id);
    }

    /** Make the seats table match the layout: change types, add new seats, remove seats outside the hall */
    private async syncSeats(tx: Tx, hallId: number, layout: HallLayout, overrides: Record<string, SeatType>) {
        const existing = await tx.seat.findMany({ where: { hallId } });
        const byId = new Map(existing.map((seat) => [seatId(seat.row, seat.number), seat]));
        const wanted = buildHallSeats(layout, overrides);
        const wantedIds = new Set(wanted.map((seat) => seatId(seat.row, seat.number)));

        const toCreate = wanted.filter((seat) => !byId.has(seatId(seat.row, seat.number)));
        const toRetype = new Map<SeatType, number[]>();

        for (const seat of wanted) {
            const old = byId.get(seatId(seat.row, seat.number));
            if (old && old.type !== seat.type) toRetype.set(seat.type, [...(toRetype.get(seat.type) ?? []), old.id]);
        }

        const outside = existing.filter((seat) => !wantedIds.has(seatId(seat.row, seat.number))).map((seat) => seat.id);

        for (const [type, ids] of toRetype) {
            await tx.seat.updateMany({ where: { id: { in: ids } }, data: { type } });
        }

        if (toCreate.length > 0) {
            await tx.seat.createMany({ data: toCreate.map((seat) => ({ ...seat, hallId })) });
        }

        if (outside.length > 0) {
            // Seats sold in past showtimes stay for history, blocked so new showtimes skip them
            await tx.seat.deleteMany({ where: { id: { in: outside }, screeningSeats: { none: {} } } });
            await tx.seat.updateMany({ where: { id: { in: outside } }, data: { type: SeatType.BLOCKED } });
        }
    }

    private parse(dto: SaveHallDto) {
        const premiumRows = dto.premiumRows.map((name) => rowNumber(name) ?? 0);

        if (premiumRows.some((row) => row < 1 || row > dto.rows)) {
            throw new BadRequestException('Premium rows must be inside the hall');
        }

        if (dto.aisles.some((aisle) => aisle >= dto.cols)) {
            throw new BadRequestException('Aisles must be between seats');
        }

        if (dto.sofaRow && dto.sofaRow.aisles.some((aisle) => aisle >= (dto.sofaRow?.count ?? 0))) {
            throw new BadRequestException('Sofa aisles must be between sofas');
        }

        const overrides: Record<string, SeatType> = {};

        for (const [id, kind] of Object.entries(dto.overrides)) {
            if (!SEAT_KINDS.includes(kind) || !parseSeatId(id)) {
                throw new BadRequestException(`Bad seat override ${id}: ${String(kind)}`);
            }
            overrides[id.toUpperCase()] = seatType(kind);
        }

        const layout: HallLayout = { rows: dto.rows, cols: dto.cols, premiumRows, sofaCount: dto.sofaRow?.count ?? null };

        return {
            layout,
            overrides,
            data: {
                name: dto.name,
                rows: dto.rows,
                cols: dto.cols,
                aisles: [...dto.aisles].sort((a, b) => a - b),
                premiumRows,
                sofaCount: layout.sofaCount,
                sofaAisles: dto.sofaRow ? [...dto.sofaRow.aisles].sort((a, b) => a - b) : [],
                formats: dto.formats.map(formatFromLabel),
            },
        };
    }

    private async saveUnique<T>(name: string, save: () => Promise<T>): Promise<T> {
        try {
            return await save();
        } catch (error) {
            if (isUniqueViolation(error)) {
                throw new ConflictException(`Hall "${name}" already exists`);
            }
            throw error;
        }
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
