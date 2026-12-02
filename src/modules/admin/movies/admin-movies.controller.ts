import { Controller, Get, Param, ParseIntPipe, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard.js';
import { RolesGuard } from '../../../common/guards/roles.guard.js';
import { Roles } from '../../../common/decorators/roles.decorator.js';
import { Role } from '../../../generated/prisma/enums.js';
import { AdminMoviesService } from './admin-movies.service.js';

@ApiTags('admin / movies')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN)
@Controller('admin')
export class AdminMoviesController {
    constructor(private readonly adminMoviesService: AdminMoviesService) {}

    @Get('movies')
    @ApiOperation({ summary: 'All movies with showtimes this week and sold upcoming showtimes' })
    findAll() {
        return this.adminMoviesService.findAll();
    }

    @Get('movies/:id')
    @ApiOperation({ summary: 'One movie for the edit form' })
    findOne(@Param('id', ParseIntPipe) id: number) {
        return this.adminMoviesService.findOne(id);
    }
}
