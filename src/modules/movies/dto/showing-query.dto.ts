import { ApiProperty } from '@nestjs/swagger';
import { Matches } from 'class-validator';

const DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

export class ShowingQueryDto {
    @ApiProperty({ example: '2026-12-12', description: 'Cinema day, YYYY-MM-DD' })
    @Matches(DATE, { message: 'date must be YYYY-MM-DD' })
    date: string;
}
