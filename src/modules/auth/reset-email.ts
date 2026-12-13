import { button, card, eyebrow, mailLayout, title } from '../mail/mail-layout.js';
import type { Mail } from '../mail/mail.service.js';

export function resetPasswordEmail(to: string, link: string): Mail {
    const top = `${eyebrow('PASSWORD RESET', '#B9B0FF')}
${title('Set a new password')}
<div style="margin-top:12px;font-size:13px;color:#CFCCD8;line-height:1.6">Someone asked to reset the password of your Ticketember account. The link works for 30 minutes and only once.</div>`;

    const html = mailLayout(
        'ACCOUNT',
        `${card('account', top)}
<div style="padding:22px 0 0">${button('Set a new password', link)}</div>`,
        "If it wasn't you, ignore this email: your password stays the same."
    );

    const text = [
        'Set a new password',
        '',
        'Someone asked to reset the password of your Ticketember account. The link works for 30 minutes and only once:',
        link,
        '',
        "If it wasn't you, ignore this email: your password stays the same.",
    ].join('\n');

    return { to, subject: 'Set a new Ticketember password', text, html };
}
