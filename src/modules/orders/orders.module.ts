import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { OrdersService } from './orders.service.js';
import { OrdersController } from './orders.controller.js';

@Module({
    imports: [BullModule.registerQueue({ name: 'orders' })],
    providers: [OrdersService],
    controllers: [OrdersController],
})
export class OrdersModule {}
