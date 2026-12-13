import { CINEMA_TIME_ZONE, cinemaClock } from '../../common/utils/cinema-time.js';
import { rowName, seatId } from '../../common/utils/hall-layout.js';
import { badge, button, card, cardRow, escape, eyebrow, facts, mailLayout, title } from '../mail/mail-layout.js';
import type { Mail } from '../mail/mail.service.js';

export type OrderEmail = {
    code: string;
    email: string;
    movieTitle: string;
    startsAt: Date;
    hall: string;
    totalCents: number;
    seats: { row: number; number: number }[];
    tickets: { code: string; row: number; number: number }[];
};

const ADMIT = ['ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX'];

const dayFormat = new Intl.DateTimeFormat('en-GB', { timeZone: CINEMA_TIME_ZONE, weekday: 'short', day: 'numeric', month: 'short' });

function day(at: Date) {
    const parts = Object.fromEntries(dayFormat.formatToParts(at).map((part) => [part.type, part.value]));
    return `${parts['weekday']} ${parts['day']} ${parts['month']}`;
}

function money(cents: number) {
    return `$${(cents / 100).toFixed(cents % 100 ? 2 : 0)}`;
}

function admit(count: number) {
    return `ADMIT ${ADMIT[count - 1] ?? count}`;
}

function seatList(seats: { row: number; number: number }[]) {
    return seats.map((seat) => seatId(seat.row, seat.number)).join(', ');
}

function showtime(order: OrderEmail, seatsStyle?: string) {
    return facts([
        { label: 'DATE', value: day(order.startsAt) },
        { label: 'TIME', value: cinemaClock(order.startsAt) },
        { label: 'HALL', value: order.hall },
        { label: 'SEATS', value: seatList(order.seats), style: seatsStyle },
    ]);
}

function stubs(tickets: OrderEmail['tickets'], qrUrl: (code: string) => string) {
    const cells = tickets.map(
        (ticket) => `<td width="50%" valign="top" style="padding:5px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#1B2420;border-radius:10px"><tr>
<td width="64" style="padding:10px"><img src="${qrUrl(ticket.code)}" width="64" height="64" alt="QR code ${escape(ticket.code)}" style="display:block;border-radius:4px"></td>
<td style="padding:10px 10px 10px 0;font-size:12px;letter-spacing:.06em;color:#F4F1EA;line-height:1.5">${escape(ticket.code)}<br><span style="color:#A09DAE">Row ${rowName(ticket.row)} · Seat ${ticket.number}</span></td>
</tr></table>
</td>`
    );
    const rows = [];
    for (let i = 0; i < cells.length; i += 2) {
        rows.push(`<tr>${cells[i]}${cells[i + 1] ?? '<td width="50%"></td>'}</tr>`);
    }
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows.join('')}</table>`;
}

export function ticketsEmail(order: OrderEmail, links: { tickets: string; qr: (code: string) => string }): Mail {
    const top = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
<td>${eyebrow(admit(order.tickets.length), '#FFC15A')}</td>
<td align="right">${badge('PAID', '#4ADE80')}</td>
</tr></table>
${title(order.movieTitle)}
<div style="margin-top:10px;font-size:13px;color:#CFCCD8">Prospekt Mall, Kyiv</div>`;

    const html = mailLayout(
        `${order.tickets.length} ${order.tickets.length === 1 ? 'TICKET' : 'TICKETS'}`,
        `${card(
            'paid',
            top,
            cardRow(showtime(order, 'color:#B9B0FF')) +
                cardRow(stubs(order.tickets, links.qr), '12px 17px 17px', 'border-top:2px dashed rgba(244,241,234,.25)')
        )}
<div style="padding:22px 0 0">${button('Open tickets', links.tickets)}</div>`,
        `Show the QR code at the entrance. Please arrive 15 minutes early.<br>Order ${escape(order.code)} · total ${money(order.totalCents)}. Ticketember is a demo project: payments are fake.`
    );

    const text = [
        `Your tickets are confirmed (order ${order.code})`,
        '',
        order.movieTitle,
        `${day(order.startsAt)} · ${cinemaClock(order.startsAt)} · ${order.hall}`,
        `Seats: ${seatList(order.seats)}`,
        `Total: ${money(order.totalCents)}`,
        '',
        ...order.tickets.map((ticket) => `${ticket.code} · Row ${rowName(ticket.row)} · Seat ${ticket.number}`),
        '',
        `Show the QR codes at the entrance: ${links.tickets}`,
        '',
        'Ticketember is a demo project: payments are fake, no real money.',
    ].join('\n');

    return { to: order.email, subject: `Your tickets for ${order.movieTitle}`, text, html };
}

export function expiredEmail(order: OrderEmail, seatsUrl: string): Mail {
    const seats = order.seats.map((seat) => seatId(seat.row, seat.number));
    const released = seats.length === 1 ? `Seat ${seats[0]} was` : `Seats ${seats.slice(0, -1).join(', ')} and ${seats.at(-1)} were`;

    const top = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
<td>${eyebrow(admit(order.seats.length), '#A09DAE')}</td>
<td align="right">${badge('EXPIRED', '#F87171')}</td>
</tr></table>
${title(order.movieTitle, '#CFCCD8')}
<div style="margin-top:10px;font-size:13px;color:#A09DAE;line-height:1.6">The 15-minute hold ended before payment. ${released} released. You were not charged.</div>`;

    const html = mailLayout(
        `ORDER ${order.code}`,
        `${card('expired', top, cardRow(showtime(order, 'color:#A09DAE;text-decoration:line-through')))}
<div style="padding:22px 0 0">${button('Choose seats again', seatsUrl)}</div>`,
        'Ticketember is a demo project: payments are fake.'
    );

    const text = [
        `Your order ${order.code} expired`,
        '',
        `The 15-minute hold ended before payment. ${released} released. You were not charged.`,
        '',
        order.movieTitle,
        `${day(order.startsAt)} · ${cinemaClock(order.startsAt)} · ${order.hall}`,
        '',
        `Choose seats again: ${seatsUrl}`,
    ].join('\n');

    return { to: order.email, subject: `Your order for ${order.movieTitle} expired`, text, html };
}
