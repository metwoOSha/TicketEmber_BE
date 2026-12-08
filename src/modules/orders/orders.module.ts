import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { OrdersService } from './orders.service.js';
import { OrdersController } from './orders.controller.js';
import { OrdersProcessor } from './orders.processor.js';
import { PaymentsModule } from '../payments/payments.module.js';

@Module({
    imports: [BullModule.registerQueue({ name: 'orders' }), PaymentsModule],
    providers: [OrdersService, OrdersProcessor],
    controllers: [OrdersController],
})
export class OrdersModule {}
