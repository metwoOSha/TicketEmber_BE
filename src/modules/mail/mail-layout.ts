export const HEADING = "font-family:'Space Grotesk',Arial,sans-serif;font-weight:700";

const LABEL = 'font-size:10px;letter-spacing:.2em;color:#A09DAE';
const BUTTON =
    'display:inline-block;padding:14px 26px;background:#F4F1EA;color:#0B0A1E;border-radius:999px;font-weight:500;font-size:14px;text-decoration:none';

export type CardTone = 'paid' | 'expired' | 'account';

const CARDS: Record<CardTone, { color: string; gradient: string; border: string }> = {
    paid: { color: '#13201A', gradient: 'linear-gradient(165deg,#16231C,#0C120F 70%)', border: 'rgba(74,222,128,.25)' },
    expired: { color: '#1E1E28', gradient: 'linear-gradient(165deg,#2A2A35,#17171F 70%)', border: 'rgba(244,241,234,.12)' },
    account: { color: '#16132E', gradient: 'linear-gradient(165deg,#1E1A3D,#100E20 70%)', border: 'rgba(185,176,255,.25)' },
};

export function escape(text: string) {
    return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function eyebrow(text: string, color: string) {
    return `<span style="font-size:11px;letter-spacing:.25em;color:${color}">${escape(text)}</span>`;
}

export function badge(text: string, color: string) {
    return `<span style="display:inline-block;font-size:11px;letter-spacing:.2em;color:${color};border:1px solid ${color};border-radius:999px;padding:3px 10px">&#9679; ${escape(text)}</span>`;
}

export function title(text: string, color = '#F4F1EA') {
    return `<div style="margin-top:14px;${HEADING};font-size:34px;line-height:1.05;letter-spacing:-.02em;color:${color}">${escape(text)}</div>`;
}

export function facts(items: { label: string; value: string; style?: string }[]) {
    const cells = items
        .map(
            (item) =>
                `<td valign="top" style="padding-right:18px"><div style="${LABEL}">${escape(item.label)}</div><div style="margin-top:2px;font-size:15px;color:#F4F1EA;${item.style ?? ''}">${escape(item.value)}</div></td>`
        )
        .join('');
    return `<table role="presentation" cellpadding="0" cellspacing="0"><tr>${cells}</tr></table>`;
}

export function card(tone: CardTone, top: string, rest = '') {
    const { color, gradient, border } = CARDS[tone];
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:${color};background-image:${gradient};border:1px solid ${border};border-radius:16px">
<tr><td style="padding:24px 22px 18px">${top}</td></tr>${rest}
</table>`;
}

export function cardRow(html: string, padding = '14px 22px 20px', border = 'border-top:1px solid rgba(244,241,234,.12)') {
    return `<tr><td style="padding:${padding};${border}">${html}</td></tr>`;
}

export function button(text: string, href: string) {
    return `<a href="${href}" style="${BUTTON}">${escape(text)} &rarr;</a>`;
}

export function mailLayout(corner: string, body: string, footer: string) {
    return `<!doctype html>
<html><body style="margin:0;padding:0;background:#050507">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#050507"><tr><td align="center" style="padding:28px 12px 40px">
<table role="presentation" width="520" cellpadding="0" cellspacing="0" style="width:100%;max-width:520px;font-family:Inter,Arial,sans-serif;font-size:14px;line-height:1.5;color:#F4F1EA">
<tr><td style="padding:0 8px 22px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
<td style="${HEADING};font-size:13px;letter-spacing:.22em;color:#F4F1EA"><span style="color:#8B7BFF">&#9679;</span>&nbsp; TICKETEMBER</td>
<td align="right" style="font-size:11px;letter-spacing:.2em;color:#B9B0FF">${escape(corner)}</td>
</tr></table>
</td></tr>
<tr><td>${body}</td></tr>
<tr><td style="padding:18px 8px 0;font-size:12px;color:#A09DAE;line-height:1.6">${footer}</td></tr>
</table>
</td></tr></table>
</body></html>`;
}
