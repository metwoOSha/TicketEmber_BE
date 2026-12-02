import { Module } from '@nestjs/common';
import { CheckInModule } from './check-in/check-in.module.js';
import { DashboardModule } from './dashboard/dashboard.module.js';
import { AdminHallsModule } from './halls/admin-halls.module.js';
import { AdminMoviesModule } from './movies/admin-movies.module.js';
import { AdminOrdersModule } from './orders/admin-orders.module.js';
import { AdminShowtimesModule } from './showtimes/admin-showtimes.module.js';

/** Back office: everything under /admin, admin role only */
@Module({
    imports: [AdminMoviesModule, AdminHallsModule, AdminShowtimesModule, AdminOrdersModule, CheckInModule, DashboardModule],
})
export class AdminModule {}
