import { Body, Controller, Get, Param, ParseIntPipe, Post, Put, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard.js';
import { RolesGuard } from '../../../common/guards/roles.guard.js';
import { Roles } from '../../../common/decorators/roles.decorator.js';
import { Role } from '../../../generated/prisma/enums.js';
import { AdminHallsService } from './admin-halls.service.js';
import { SaveHallDto } from './dto/save-hall.dto.js';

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

    @Post()
    @ApiOperation({ summary: 'Create a hall and its seats' })
    create(@Body() dto: SaveHallDto) {
        return this.adminHallsService.create(dto);
    }

    @Put(':id')
    @ApiOperation({ summary: 'Save a hall. Rows, columns and sofas are locked (409) while it has upcoming showtimes' })
    update(@Param('id', ParseIntPipe) id: number, @Body() dto: SaveHallDto) {
        return this.adminHallsService.update(id, dto);
    }
}
