import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Matches, Max, Min } from 'class-validator';

const DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

export class ShowtimesDayQueryDto {
    @ApiProperty({ example: '2026-12-05', description: 'Cinema (Kyiv) date' })
    @Matches(DATE, { message: 'date must be YYYY-MM-DD' })
    date: string;
}

export class ShowtimeCountsQueryDto {
    @ApiProperty({ example: '2026-12-01', description: 'First cinema date' })
    @Matches(DATE, { message: 'from must be YYYY-MM-DD' })
    from: string;

    @ApiPropertyOptional({ example: 7, default: 7 })
    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1)
    @Max(62)
    days: number = 7;
}
