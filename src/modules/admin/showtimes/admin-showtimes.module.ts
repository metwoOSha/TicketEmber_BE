import { Module } from '@nestjs/common';
import { AdminShowtimesController } from './admin-showtimes.controller.js';
import { AdminShowtimesService } from './admin-showtimes.service.js';

@Module({
    controllers: [AdminShowtimesController],
    providers: [AdminShowtimesService],
    exports: [AdminShowtimesService],
})
export class AdminShowtimesModule {}
