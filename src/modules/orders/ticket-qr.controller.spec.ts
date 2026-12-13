import { NotFoundException } from '@nestjs/common';
import { TicketQrController } from './ticket-qr.controller.js';

describe('TicketQrController', () => {
    const controller = new TicketQrController();

    it('draws a PNG for a ticket code', async () => {
        const file = await controller.qr('94DC4B8C-01');
        const chunks: Buffer[] = [];
        for await (const chunk of file.getStream()) chunks.push(chunk as Buffer);
        const png = Buffer.concat(chunks);

        expect(file.getHeaders().type).toBe('image/png');
        expect(png.subarray(1, 4).toString()).toBe('PNG');
    });

    it('refuses anything that is not a ticket code', async () => {
        await expect(controller.qr('hello')).rejects.toBeInstanceOf(NotFoundException);
        await expect(controller.qr('94DC4B8C-01x')).rejects.toBeInstanceOf(NotFoundException);
    });
});
