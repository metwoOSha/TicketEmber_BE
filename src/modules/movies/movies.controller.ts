import { Body, Controller, Get, Param, ParseIntPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ImportMovieDto } from './dto/import-movie.dto.js';
import { MoviesService } from './movies.service.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { RolesGuard } from '../../common/guards/roles.guard.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { Role } from '../../generated/prisma/enums.js';
import { ShowingQueryDto } from './dto/showing-query.dto.js';
import { SearchQueryDto } from './dto/search-query.dto.js';

@ApiTags('movies')
@Controller('movies')
export class MoviesController {
    constructor(private readonly moviesService: MoviesService) {}

    @Post('import')
    @UseGuards(JwtAuthGuard, RolesGuard)
    @Roles(Role.ADMIN)
    @ApiBearerAuth()
    @ApiOperation({ summary: 'Import a movie from TMDB by its id' })
    async importMovie(@Body() dto: ImportMovieDto) {
        return this.moviesService.importFromTmdb(dto.tmdbId);
    }

    @Get()
    @ApiOperation({ summary: 'List all movies' })
    async findAll() {
        return this.moviesService.findAll();
    }

    @Get('upcoming')
    @ApiOperation({ summary: 'Movies coming soon' })
    async findUpcoming() {
        return this.moviesService.findUpcoming();
    }

    @Get('search')
    @ApiOperation({ summary: 'Search movies showing now and coming soon by title' })
    async search(@Query() query: SearchQueryDto) {
        return this.moviesService.search(query.q);
    }

    @Get('showing')
    @ApiOperation({ summary: 'Movies in release with showtimes on one cinema day, or on their next day with showtimes' })
    async findShowing(@Query() query: ShowingQueryDto) {
        return this.moviesService.findShowing(query.date);
    }

    @Get(':id')
    @ApiOperation({ summary: 'A movie page' })
    async findOne(@Param('id', ParseIntPipe) id: number) {
        return this.moviesService.findOne(id);
    }

    @Get(':id/sessions')
    @ApiOperation({ summary: 'Showtimes of a movie for the next two weeks' })
    async findSessions(@Param('id', ParseIntPipe) id: number) {
        return this.moviesService.findSessions(id);
    }

    @Get(':id/more')
    @ApiOperation({ summary: 'Other movies showing now' })
    async findMore(@Param('id', ParseIntPipe) id: number) {
        return this.moviesService.findMore(id);
    }
}
