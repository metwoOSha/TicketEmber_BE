import { ApiProperty } from '@nestjs/swagger';
import { IsInt, IsString, Length, Min } from 'class-validator';

export class CheckTicketDto {
    @ApiProperty({ example: '5D3E0A9B-01', description: 'Ticket code from the QR or typed by hand' })
    @IsString()
    @Length(1, 40)
    ticketId: string;

    @ApiProperty({ example: 12, description: 'Showtime the door is open for' })
    @IsInt()
    @Min(1)
    showtimeId: number;
}
