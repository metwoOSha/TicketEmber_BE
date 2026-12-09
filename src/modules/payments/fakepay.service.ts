import { BadGatewayException, Inject, Injectable } from '@nestjs/common';
import { type AppConfig, appConfig, type FakePayConfig, fakepayConfig } from '../../config/index.js';
import type { Order } from '../../generated/prisma/client.js';

const REQUEST_TIMEOUT_MS = 30_000;

export type FakePayPayment = {
    id: string;
    status: 'pending' | 'succeeded' | 'expired' | 'refunded';
    checkoutUrl: string;
};

@Injectable()
export class FakepayService {
    constructor(
        @Inject(fakepayConfig.KEY) private readonly fakepay: FakePayConfig,
        @Inject(appConfig.KEY) private readonly app: AppConfig
    ) {}

    private async request<T>(path: string, body?: object, headers: Record<string, string> = {}): Promise<T> {
        const res = await fetch(`${this.fakepay.apiUrl}${path}`, {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${this.fakepay.secretKey}`,
                'Content-Type': 'application/json',
                ...headers,
            },
            body: body ? JSON.stringify(body) : undefined,
            signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });

        if (!res.ok) {
            const reason = (await res.json().catch(() => null)) as { message?: string } | null;
            throw new BadGatewayException(`FakePay answered ${res.status}: ${reason?.message ?? 'no reason'}`);
        }

        return res.json() as Promise<T>;
    }

    createPayment(order: Order, seats: number) {
        const orderUrl = `${this.app.frontendUrl}/orders/${order.id}`;

        return this.request<FakePayPayment>(
            '/v1/payments',
            {
                amount: order.totalAmount,
                currency: 'USD',
                orderReference: order.code,
                description: seats === 1 ? '1 ticket' : `${seats} tickets`,
                expiresAt: order.expiresAt.toISOString(),
                successUrl: `${orderUrl}?paid=1`,
                cancelUrl: orderUrl,
                metadata: { orderId: order.id },
            },
            { 'Idempotency-Key': order.id }
        );
    }

    expirePayment(paymentId: string) {
        return this.request<FakePayPayment>(`/v1/payments/${paymentId}/expire`);
    }

    refundPayment(paymentId: string) {
        return this.request<FakePayPayment>(`/v1/payments/${paymentId}/refund`);
    }
}
