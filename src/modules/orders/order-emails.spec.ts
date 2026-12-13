import { expiredEmail, type OrderEmail, ticketsEmail } from './order-emails.js';

const order: OrderEmail = {
    code: '94DC0B8C',
    email: 'dima@example.com',
    movieTitle: 'Tom & Jerry <3',
    startsAt: new Date('2026-11-24T16:00:00.000Z'),
    hall: 'Small Hall',
    totalCents: 2000,
    seats: [
        { row: 3, number: 5 },
        { row: 3, number: 6 },
    ],
    tickets: [
        { code: '94DC0B8C-01', row: 3, number: 5 },
        { code: '94DC0B8C-02', row: 3, number: 6 },
    ],
};

const links = {
    tickets: 'https://ticketember.test/tickets/1',
    qr: (code: string) => `https://api.ticketember.test/tickets/${code}/qr.png`,
};

describe('order emails', () => {
    it('lists the tickets, the showtime in cinema time and the link', () => {
        const mail = ticketsEmail(order, links);

        expect(mail.to).toBe('dima@example.com');
        expect(mail.text).toContain('Tue 24 Nov · 18:00 · Small Hall');
        expect(mail.text).toContain('Seats: C5, C6');
        expect(mail.text).toContain('Total: $20');
        expect(mail.text).toContain('94DC0B8C-02 · Row C · Seat 6');
        expect(mail.html).toContain('https://ticketember.test/tickets/1');
        expect(mail.html).toContain('ADMIT TWO');
    });

    it('shows a QR image for every ticket', () => {
        const mail = ticketsEmail(order, links);

        expect(mail.html).toContain('https://api.ticketember.test/tickets/94DC0B8C-01/qr.png');
        expect(mail.html).toContain('https://api.ticketember.test/tickets/94DC0B8C-02/qr.png');
    });

    it('escapes the movie title in HTML', () => {
        const mail = ticketsEmail(order, links);

        expect(mail.html).toContain('Tom &amp; Jerry &lt;3');
        expect(mail.html).not.toContain('Tom & Jerry <3');
    });

    it('says which seats were released, in the right number', () => {
        expect(expiredEmail(order, 'x').text).toContain('Seats C5 and C6 were released.');
        expect(expiredEmail({ ...order, seats: [{ row: 1, number: 2 }] }, 'x').text).toContain('Seat A2 was released.');
    });
});
