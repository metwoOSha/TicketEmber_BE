import { Module } from '@nestjs/common';
import { AdminMoviesModule } from './movies/admin-movies.module.js';

/** Back office: everything under /admin, admin role only */
@Module({
    imports: [AdminMoviesModule],
})
export class AdminModule {}
