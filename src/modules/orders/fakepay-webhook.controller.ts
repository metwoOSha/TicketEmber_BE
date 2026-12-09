import { Controller, Headers, HttpCode, HttpStatus, Inject, Post, Req, UnauthorizedException, type RawBodyRequest } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { Request } from 'express';
import { type FakePayConfig, fakepayConfig } from '../../config/index.js';
import { verifyFakePaySignature } from '../payments/fakepay-signature.js';
import { OrdersService } from './orders.service.js';

/** What FakePay sends; only the fields Ticketember reads */
type FakePayEvent = {
    id: string;
    type: 'payment.succeeded' | 'payment.refunded' | 'payment.expired' | 'webhook.test';
    data: { payment?: { id: string } };
};

/** FakePay tells us here that a payment went through. No login: the signature proves it is FakePay */
@ApiExcludeController()
@Controller('payments/fakepay')
export class FakePayWebhookController {
    constructor(
        private readonly ordersService: OrdersService,
        @Inject(fakepayConfig.KEY) private readonly fakepay: FakePayConfig
    ) {}

    @Post('webhook')
    @HttpCode(HttpStatus.OK)
    async receive(@Req() req: RawBodyRequest<Request>, @Headers('fakepay-signature') signature: string | undefined) {
        const rawBody = req.rawBody?.toString('utf8') ?? '';

        if (!verifyFakePaySignature(this.fakepay.webhookSecret, rawBody, signature)) {
            throw new UnauthorizedException('Bad FakePay signature');
        }

        const event = JSON.parse(rawBody) as FakePayEvent;

        if (event.type === 'payment.succeeded' && event.data.payment) {
            await this.ordersService.markPaid(event.data.payment.id);
        }

        return { received: true };
    }
}
