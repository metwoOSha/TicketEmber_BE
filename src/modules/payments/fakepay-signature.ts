import { createHmac, timingSafeEqual } from 'node:crypto';

/** A webhook older than this is refused: someone may be sending an old one again */
const TOLERANCE_SECONDS = 300;

/** True when FakePay signed this exact body with our webhook secret, less than 5 minutes ago */
export function verifyFakePaySignature(secret: string, rawBody: string, header: string | undefined): boolean {
    if (!header) return false;

    const parts = Object.fromEntries(header.split(',').map((part) => part.split('=') as [string, string]));
    const timestamp = Number(parts['t']);

    if (!Number.isInteger(timestamp) || !parts['v1']) return false;
    if (Math.abs(Date.now() / 1000 - timestamp) > TOLERANCE_SECONDS) return false;

    const expected = createHmac('sha256', secret).update(`${timestamp}.${rawBody}`).digest();
    const received = Buffer.from(parts['v1'], 'hex');

    return expected.length === received.length && timingSafeEqual(expected, received);
}
