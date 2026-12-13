import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { OrdersService } from './orders.service.js';
import { OrdersController } from './orders.controller.js';
import { OrdersProcessor } from './orders.processor.js';
import { PaymentsModule } from '../payments/payments.module.js';
import { MailModule } from '../mail/mail.module.js';
import { TicketQrController } from './ticket-qr.controller.js';
import { FakePayWebhookController } from './fakepay-webhook.controller.js';

@Module({
    imports: [BullModule.registerQueue({ name: 'orders' }), PaymentsModule, MailModule],
    providers: [OrdersService, OrdersProcessor],
    controllers: [OrdersController, FakePayWebhookController, TicketQrController],
    exports: [OrdersService],
})
export class OrdersModule {}
