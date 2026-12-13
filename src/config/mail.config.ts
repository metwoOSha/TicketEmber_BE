import { ConfigType, registerAs } from '@nestjs/config';

export const mailConfig = registerAs('mail', () => ({
    brevoApiKey: process.env.BREVO_API_KEY || null,
    from: process.env.MAIL_FROM || 'Ticketember <no-reply@ticketember.local>',
}));

export type MailConfig = ConfigType<typeof mailConfig>;
