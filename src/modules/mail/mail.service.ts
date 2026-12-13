import { Inject, Injectable, Logger } from '@nestjs/common';
import { type MailConfig, mailConfig } from '../../config/index.js';

export type Mail = { to: string; subject: string; text: string; html?: string };

const BREVO_URL = 'https://api.brevo.com/v3/smtp/email';

export function parseAddress(address: string): { name?: string; email: string } {
    const match = /^\s*(.*?)\s*<([^>]+)>\s*$/.exec(address);
    if (!match) return { email: address.trim() };

    const name = match[1].replace(/^"|"$/g, '');
    return name ? { name, email: match[2] } : { email: match[2] };
}

@Injectable()
export class MailService {
    private readonly logger = new Logger(MailService.name);

    constructor(@Inject(mailConfig.KEY) private readonly config: MailConfig) {}

    async send(mail: Mail): Promise<void> {
        if (!this.config.brevoApiKey) {
            this.logger.log(`Email to ${mail.to} not sent (no BREVO_API_KEY): ${mail.subject}\n${mail.text}`);
            return;
        }

        const res = await fetch(BREVO_URL, {
            method: 'POST',
            headers: { 'api-key': this.config.brevoApiKey, 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify({
                sender: parseAddress(this.config.from),
                to: [{ email: mail.to }],
                subject: mail.subject,
                textContent: mail.text,
                ...(mail.html ? { htmlContent: mail.html } : {}),
            }),
            signal: AbortSignal.timeout(10_000),
        });

        if (!res.ok) {
            const reason = await res.text().catch(() => '');
            throw new Error(`Brevo answered ${res.status}: ${reason.slice(0, 300)}`);
        }
    }
}
