import { Module } from '@nestjs/common';
import { AdminHallsModule } from './halls/admin-halls.module.js';
import { AdminMoviesModule } from './movies/admin-movies.module.js';
import { AdminShowtimesModule } from './showtimes/admin-showtimes.module.js';

/** Back office: everything under /admin, admin role only */
@Module({
    imports: [AdminMoviesModule, AdminHallsModule, AdminShowtimesModule],
})
export class AdminModule {}
