import { Controller, Get, Header, NotFoundException, Param, StreamableFile } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import QRCode from 'qrcode';
import { ORDER_CODE_ALPHABET, ORDER_CODE_LENGTH } from '../../common/utils/order-code.js';

const TICKET_CODE = new RegExp(`^[${ORDER_CODE_ALPHABET}]{${ORDER_CODE_LENGTH}}-\\d{2}$`);

@ApiTags('tickets')
@Controller('tickets')
export class TicketQrController {
    @Get(':code/qr.png')
    @Header('Cache-Control', 'public, max-age=31536000, immutable')
    @ApiOperation({ summary: 'QR code of a ticket as a PNG, for emails' })
    async qr(@Param('code') code: string) {
        if (!TICKET_CODE.test(code)) {
            throw new NotFoundException('Ticket not found');
        }

        const png = await QRCode.toBuffer(code, { width: 240, margin: 2, color: { dark: '#0B0B10', light: '#F4F1EA' } });
        return new StreamableFile(png, { type: 'image/png' });
    }
}
