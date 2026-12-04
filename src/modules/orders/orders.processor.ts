import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { OrdersService } from './orders.service.js';

@Processor('orders')
export class OrdersProcessor extends WorkerHost {
    constructor(private readonly ordersService: OrdersService) {
        super();
    }

    async process(job: Job<{ orderId: string }>) {
        if (job.name === 'expire-order') {
            await this.ordersService.expire(job.data.orderId);
        }

        if (job.name === 'expire-overdue') {
            return await this.ordersService.expireOverdue();
        }
    }
}
