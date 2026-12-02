import { Body, Controller, Get, Param, ParseIntPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard.js';
import { RolesGuard } from '../../../common/guards/roles.guard.js';
import { Roles } from '../../../common/decorators/roles.decorator.js';
import { Role } from '../../../generated/prisma/enums.js';
import { AdminShowtimesService } from './admin-showtimes.service.js';
import { CreateShowtimeDto, ShowtimeCountsQueryDto, ShowtimePricesDto, ShowtimesDayQueryDto } from './dto/showtime.dto.js';

@ApiTags('admin / showtimes')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN)
@Controller('admin/showtimes')
export class AdminShowtimesController {
    constructor(private readonly adminShowtimesService: AdminShowtimesService) {}

    @Get()
    @ApiOperation({ summary: 'Showtimes of one cinema day, cancelled ones included' })
    findByDate(@Query() query: ShowtimesDayQueryDto) {
        return this.adminShowtimesService.findByDate(query.date);
    }

    @Get('counts')
    @ApiOperation({ summary: 'Active showtimes per day, for the day picker' })
    countByDay(@Query() query: ShowtimeCountsQueryDto) {
        return this.adminShowtimesService.countByDay(query.from, query.days);
    }

    @Get(':id')
    @ApiOperation({ summary: 'A showtime with its orders' })
    findOne(@Param('id', ParseIntPipe) id: number) {
        return this.adminShowtimesService.findOne(id);
    }

    @Post()
    @ApiOperation({ summary: 'Create a showtime. 409 with { movieTitle, from, to, nextFree } if the hall is busy' })
    create(@Body() dto: CreateShowtimeDto) {
        return this.adminShowtimesService.create(dto);
    }

    @Patch(':id/prices')
    @ApiOperation({ summary: 'Change prices of seats still on sale' })
    updatePrices(@Param('id', ParseIntPipe) id: number, @Body() dto: ShowtimePricesDto) {
        return this.adminShowtimesService.updatePrices(id, dto);
    }
}
