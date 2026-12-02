import { Body, Controller, Get, HttpCode, HttpStatus, ParseIntPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard.js';
import { RolesGuard } from '../../../common/guards/roles.guard.js';
import { Roles } from '../../../common/decorators/roles.decorator.js';
import { CurrentUser } from '../../../common/decorators/current-user.decorator.js';
import { Role } from '../../../generated/prisma/enums.js';
import type { AuthUser } from '../../auth/auth.types.js';
import { CheckInService } from './check-in.service.js';
import { CheckTicketDto } from './dto/check-ticket.dto.js';

@ApiTags('admin / check-in')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN)
@Controller('admin/check-in')
export class CheckInController {
    constructor(private readonly checkInService: CheckInService) {}

    @Post('check')
    @HttpCode(HttpStatus.OK)
    @ApiOperation({ summary: 'Check a ticket: valid, used, wrong-showtime, unpaid or not-found' })
    check(@CurrentUser() user: AuthUser, @Body() dto: CheckTicketDto) {
        return this.checkInService.check(dto.ticketId, dto.showtimeId, user.id);
    }

    @Post('admit')
    @HttpCode(HttpStatus.OK)
    @ApiOperation({ summary: 'Let a valid ticket in. 409 if it is not valid or was just used' })
    admit(@CurrentUser() user: AuthUser, @Body() dto: CheckTicketDto) {
        return this.checkInService.admit(dto.ticketId, dto.showtimeId, user.id);
    }

    @Get('scans')
    @ApiQuery({ name: 'showtimeId', required: false })
    @ApiOperation({ summary: 'Last scans at the door' })
    lastScans(@Query('showtimeId', new ParseIntPipe({ optional: true })) showtimeId?: number) {
        return this.checkInService.lastScans(showtimeId);
    }
}
