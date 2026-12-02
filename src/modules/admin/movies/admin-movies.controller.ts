import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseIntPipe, Post, Put, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard.js';
import { RolesGuard } from '../../../common/guards/roles.guard.js';
import { Roles } from '../../../common/decorators/roles.decorator.js';
import { Role } from '../../../generated/prisma/enums.js';
import { AdminMoviesService } from './admin-movies.service.js';
import { SaveMovieDto } from './dto/save-movie.dto.js';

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

    @Post('movies')
    @ApiOperation({ summary: 'Add a movie by hand, without TMDB' })
    create(@Body() dto: SaveMovieDto) {
        return this.adminMoviesService.create(dto);
    }

    @Put('movies/:id')
    @ApiOperation({ summary: 'Edit a movie. Archiving fails with 409 while upcoming showtimes have sold tickets' })
    update(@Param('id', ParseIntPipe) id: number, @Body() dto: SaveMovieDto) {
        return this.adminMoviesService.update(id, dto);
    }

    @Post('movies/:id/archive')
    @HttpCode(HttpStatus.OK)
    @ApiOperation({ summary: 'Archive a movie. 409 while upcoming showtimes have sold tickets' })
    archive(@Param('id', ParseIntPipe) id: number) {
        return this.adminMoviesService.archive(id);
    }
}
