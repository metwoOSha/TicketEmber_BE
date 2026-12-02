import { Module } from '@nestjs/common';
import { MoviesModule } from '../../movies/movies.module.js';
import { AdminMoviesController } from './admin-movies.controller.js';
import { AdminMoviesService } from './admin-movies.service.js';

@Module({
    imports: [MoviesModule],
    controllers: [AdminMoviesController],
    providers: [AdminMoviesService],
})
export class AdminMoviesModule {}
