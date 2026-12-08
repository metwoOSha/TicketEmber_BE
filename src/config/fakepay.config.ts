import { ConfigType, registerAs } from '@nestjs/config';

export const fakepayConfig = registerAs('fakepay', () => ({
    apiUrl: process.env.FAKEPAY_API_URL as string,
    secretKey: process.env.FAKEPAY_SECRET_KEY as string,
    webhookSecret: process.env.FAKEPAY_WEBHOOK_SECRET as string,
}));

export type FakePayConfig = ConfigType<typeof fakepayConfig>;
