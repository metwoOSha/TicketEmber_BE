import { Module } from '@nestjs/common';
import { AdminShowtimesModule } from '../showtimes/admin-showtimes.module.js';
import { DashboardController } from './dashboard.controller.js';
import { DashboardService } from './dashboard.service.js';

@Module({
    imports: [AdminShowtimesModule],
    controllers: [DashboardController],
    providers: [DashboardService],
})
export class DashboardModule {}
