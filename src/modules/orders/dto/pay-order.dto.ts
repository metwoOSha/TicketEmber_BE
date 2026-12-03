import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsOptional } from 'class-validator';

export class PayOrderDto {
    @ApiPropertyOptional({ default: false, description: 'Fake payment: decline the card' })
    @IsOptional()
    @IsBoolean()
    simulateFail?: boolean;
}
