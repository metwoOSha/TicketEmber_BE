import { Controller, Get, Param, ParseIntPipe, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard.js';
import { RolesGuard } from '../../../common/guards/roles.guard.js';
import { Roles } from '../../../common/decorators/roles.decorator.js';
import { Role } from '../../../generated/prisma/enums.js';
import { AdminHallsService } from './admin-halls.service.js';

@ApiTags('admin / halls')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN)
@Controller('admin/halls')
export class AdminHallsController {
    constructor(private readonly adminHallsService: AdminHallsService) {}

    @Get()
    @ApiOperation({ summary: 'Halls with their layout and hand-painted seats' })
    findAll() {
        return this.adminHallsService.findAll();
    }

    @Get(':id')
    @ApiOperation({ summary: 'One hall' })
    findOne(@Param('id', ParseIntPipe) id: number) {
        return this.adminHallsService.findOne(id);
    }
}
