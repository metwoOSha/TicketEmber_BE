import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { ScreeningSeatStatus, ScreeningStatus, SeatType } from '../../generated/prisma/client.js';
import { seatId } from '../../common/utils/hall-layout.js';
import { formatLabel } from '../../common/utils/screening-format.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { CreateScreeningDto } from './dto/create-screening.dto.js';
import { FindScreeningsQueryDto } from './dto/find-screenings-query.dto.js';
import { createScreeningSeats } from './screening-seats.js';

const SCREENING_BUFFER_MINUTES = 20;

@Injectable()
export class ScreeningsService {
    constructor(private readonly prismaService: PrismaService) {}

    async create(dto: CreateScreeningDto) {
        const [movie, hall] = await Promise.all([
            this.prismaService.movie.findUnique({ where: { id: dto.movieId } }),
            this.prismaService.hall.findUnique({ where: { id: dto.hallId } }),
        ]);

        if (!movie) {
            throw new NotFoundException(`Movie ${dto.movieId} not found`);
        }

        if (!hall) {
            throw new NotFoundException(`Hall ${dto.hallId} not found`);
        }

        const durationMinutes = movie.runtimeMinutes + SCREENING_BUFFER_MINUTES;
        const endsAt = new Date(dto.startsAt.getTime() + durationMinutes * 60_000);

        const overlapping = await this.prismaService.screening.findFirst({
            where: {
                hallId: dto.hallId,
                status: ScreeningStatus.ACTIVE,
                startsAt: { lt: endsAt },
                endsAt: { gt: dto.startsAt },
            },
        });

        if (overlapping) {
            throw new ConflictException('Hall is already booked for this time');
        }

        return await this.prismaService.$transaction(async (tx) => {
            const screening = await tx.screening.create({
                data: {
                    movieId: dto.movieId,
                    hallId: dto.hallId,
                    startsAt: dto.startsAt,
                    endsAt,
                    standardPrice: dto.standardPrice,
                    premiumPrice: dto.premiumPrice,
                },
            });

            await createScreeningSeats(tx, screening.id, dto.hallId, dto);

            return screening;
        });
    }

    async findAll(query: FindScreeningsQueryDto) {
        return await this.prismaService.screening.findMany({
            where: {
                movieId: query.movieId,
                status: ScreeningStatus.ACTIVE,
                startsAt: { gte: query.from ?? new Date(), lte: query.to },
            },
            orderBy: { startsAt: 'asc' },
            include: {
                movie: { select: { id: true, title: true, posterPath: true, runtimeMinutes: true } },
                hall: { select: { id: true, name: true } },
            },
        });
    }

    async findSeats(id: number) {
        const screening = await this.prismaService.screening.findUnique({
            where: { id },
            include: {
                movie: { select: { id: true, title: true } },
                hall: { select: { name: true, rows: true, cols: true, aisles: true, sofaAisles: true } },
            },
        });

        if (!screening) {
            throw new NotFoundException(`Screening ${id} not found`);
        }

        const screeningSeats = await this.prismaService.screeningSeat.findMany({
            where: { screeningId: id },
            include: { seat: true },
            orderBy: [{ seat: { row: 'asc' } }, { seat: { number: 'asc' } }],
        });

        const now = new Date();

        const seats = screeningSeats.map((screeningSeat) => {
            const isHoldExpired =
                screeningSeat.status === ScreeningSeatStatus.HELD && screeningSeat.heldUntil !== null && screeningSeat.heldUntil <= now;

            return {
                id: screeningSeat.id,
                label: seatId(screeningSeat.seat.row, screeningSeat.seat.number),
                row: screeningSeat.seat.row,
                number: screeningSeat.seat.number,
                type: screeningSeat.seat.type,
                price: screeningSeat.price,
                status: isHoldExpired ? ScreeningSeatStatus.FREE : screeningSeat.status,
                span: screeningSeat.seat.type === SeatType.SOFA ? 3 : 1,
            };
        });

        return {
            id: screening.id,
            startsAt: screening.startsAt,
            format: formatLabel(screening.format),
            language: screening.language,
            movie: screening.movie,
            hall: screening.hall,
            standardPrice: screening.standardPrice,
            premiumPrice: screening.premiumPrice,
            seats,
        };
    }

    async findOne(id: number) {
        const screening = await this.prismaService.screening.findUnique({
            where: { id },
            include: { hall: true, movie: true },
        });

        if (!screening) {
            throw new NotFoundException(`Screening ${id} not found`);
        }

        return screening;
    }
}
