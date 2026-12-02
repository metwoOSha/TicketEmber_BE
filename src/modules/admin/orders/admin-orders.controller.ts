import { Controller, Get, Header, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProduces, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard.js';
import { RolesGuard } from '../../../common/guards/roles.guard.js';
import { Roles } from '../../../common/decorators/roles.decorator.js';
import { CurrentUser } from '../../../common/decorators/current-user.decorator.js';
import { Role } from '../../../generated/prisma/enums.js';
import type { AuthUser } from '../../auth/auth.types.js';
import { AdminOrdersService } from './admin-orders.service.js';
import { FindOrdersQueryDto } from './dto/find-orders-query.dto.js';

@ApiTags('admin / orders')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN)
@Controller('admin/orders')
export class AdminOrdersController {
    constructor(private readonly adminOrdersService: AdminOrdersService) {}

    @Get()
    @ApiOperation({ summary: 'Orders page with filter, search, sort and counts per status' })
    findPage(@Query() query: FindOrdersQueryDto) {
        return this.adminOrdersService.findPage(query);
    }

    @Get('export.csv')
    @Header('Content-Type', 'text/csv; charset=utf-8')
    @Header('Content-Disposition', 'attachment; filename="orders.csv"')
    @ApiProduces('text/csv')
    @ApiOperation({ summary: 'Orders matching the filter as a CSV file' })
    exportCsv(@Query() query: FindOrdersQueryDto) {
        return this.adminOrdersService.exportCsv(query);
    }

    @Get(':id')
    @ApiOperation({ summary: 'One order with its history' })
    findOne(@Param('id', ParseUUIDPipe) id: string) {
        return this.adminOrdersService.findOne(id);
    }

    @Post(':id/cancel')
    @HttpCode(HttpStatus.OK)
    @ApiOperation({ summary: 'Cancel an order; a paid one is refunded' })
    cancel(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
        return this.adminOrdersService.cancel(id, user.id);
    }
}
