import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard.js';
import { RolesGuard } from '../../../common/guards/roles.guard.js';
import { Roles } from '../../../common/decorators/roles.decorator.js';
import { Role } from '../../../generated/prisma/enums.js';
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
}
