import { ConflictException, Injectable } from '@nestjs/common';
import { CheckInResult, OrderStatus } from '../../../generated/prisma/enums.js';
import { seatId } from '../../../common/utils/hall-layout.js';
import { normalizeTicketCode } from '../../../common/utils/ticket-code.js';
import { PrismaService } from '../../../prisma/prisma.service.js';

const SCANS_SHOWN = 20;
/** An admit marks the scan of the same ticket made this recently, instead of adding a new line */
const ADMIT_AFTER_CHECK_MS = 10 * 60_000;

/** "WRONG_SHOWTIME" -> "wrong-showtime" */
function resultName(result: CheckInResult): string {
    return result.toLowerCase().replaceAll('_', '-');
}

@Injectable()
export class CheckInService {
    constructor(private readonly prismaService: PrismaService) {}

    /** Look a ticket up and say if it can go in. Every check is logged as a scan. */
    async check(ticketId: string, showtimeId: number, actorId: string) {
        const check = await this.lookUp(ticketId, showtimeId);

        await this.prismaService.checkInScan.create({
            data: { ticketCode: check.ticketId, screeningId: showtimeId, result: check.result, actorId },
        });

        return this.present(check);
    }

    /** Let a valid ticket in. Two staff admitting the same ticket at once: only one wins, the other gets 409 */
    async admit(ticketId: string, showtimeId: number, actorId: string) {
        const check = await this.lookUp(ticketId, showtimeId);

        if (check.result !== CheckInResult.VALID || !check.id) {
            throw new ConflictException({ message: 'This ticket can not be used', ...this.present(check) });
        }

        const usedAt = new Date();
        const admitted = await this.prismaService.ticket.updateMany({
            where: { id: check.id, usedAt: null },
            data: { usedAt },
        });

        if (admitted.count === 0) {
            const used = await this.lookUp(ticketId, showtimeId);
            throw new ConflictException({ message: 'This ticket is already used', ...this.present(used) });
        }

        await this.logAdmit(check.ticketId, showtimeId, actorId);

        return this.present({ ...check, usedAt });
    }

    async lastScans(showtimeId?: number) {
        const scans = await this.prismaService.checkInScan.findMany({
            where: { screeningId: showtimeId },
            orderBy: { createdAt: 'desc' },
            take: SCANS_SHOWN,
        });

        return scans.map((scan) => ({ at: scan.createdAt.toISOString(), ticketId: scan.ticketCode, result: resultName(scan.result) }));
    }

    private async logAdmit(ticketCode: string, showtimeId: number, actorId: string) {
        const recent = await this.prismaService.checkInScan.findFirst({
            where: {
                ticketCode,
                screeningId: showtimeId,
                result: CheckInResult.VALID,
                createdAt: { gt: new Date(Date.now() - ADMIT_AFTER_CHECK_MS) },
            },
            orderBy: { createdAt: 'desc' },
        });

        if (recent) {
            await this.prismaService.checkInScan.update({ where: { id: recent.id }, data: { result: CheckInResult.CHECKED_IN } });
        } else {
            await this.prismaService.checkInScan.create({
                data: { ticketCode, screeningId: showtimeId, result: CheckInResult.CHECKED_IN, actorId },
            });
        }
    }

    private async lookUp(input: string, showtimeId: number) {
        const code = normalizeTicketCode(input);
        const ticket = await this.prismaService.ticket.findUnique({
            where: { code },
            include: {
                order: { select: { code: true, status: true, user: { select: { email: true } } } },
                screeningSeat: {
                    select: {
                        seat: { select: { row: true, number: true } },
                        screening: {
                            select: { id: true, startsAt: true, movie: { select: { title: true } }, hall: { select: { name: true } } },
                        },
                    },
                },
            },
        });

        if (!ticket) {
            return { result: CheckInResult.NOT_FOUND, ticketId: code, id: null, ticket: null, usedAt: null };
        }

        const result =
            ticket.order.status !== OrderStatus.PAID
                ? CheckInResult.UNPAID
                : ticket.screeningSeat.screening.id !== showtimeId
                  ? CheckInResult.WRONG_SHOWTIME
                  : ticket.usedAt
                    ? CheckInResult.USED
                    : CheckInResult.VALID;

        return { result, ticketId: code, id: ticket.id, ticket, usedAt: ticket.usedAt };
    }

    private present(check: Awaited<ReturnType<CheckInService['lookUp']>>) {
        const { ticket } = check;
        const screening = ticket?.screeningSeat.screening;

        return {
            result: resultName(check.result),
            ticketId: check.ticketId,
            seat: ticket ? seatId(ticket.screeningSeat.seat.row, ticket.screeningSeat.seat.number) : null,
            movieTitle: screening?.movie.title ?? null,
            showtimeId: screening?.id ?? null,
            startsAt: screening?.startsAt.toISOString() ?? null,
            hallName: screening?.hall.name ?? null,
            orderCode: ticket?.order.code ?? null,
            email: ticket?.order.user.email ?? null,
            usedAt: check.usedAt?.toISOString() ?? null,
        };
    }
}
