import { Module } from '@nestjs/common';
import { OrdersModule } from '../../orders/orders.module.js';
import { AdminShowtimesController } from './admin-showtimes.controller.js';
import { AdminShowtimesService } from './admin-showtimes.service.js';

@Module({
    imports: [OrdersModule],
    controllers: [AdminShowtimesController],
    providers: [AdminShowtimesService],
    exports: [AdminShowtimesService],
})
export class AdminShowtimesModule {}
