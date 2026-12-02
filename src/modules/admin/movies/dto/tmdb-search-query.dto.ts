import { ApiProperty } from '@nestjs/swagger';
import { IsString, Length } from 'class-validator';

export class TmdbSearchQueryDto {
    @ApiProperty({ example: 'Arrival' })
    @IsString()
    @Length(2, 100)
    q: string;
}
