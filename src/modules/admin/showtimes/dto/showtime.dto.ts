import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Length, Matches, Max, Min } from 'class-validator';
import { FORMAT_LABEL_LIST, type FormatLabel } from '../../../../common/utils/screening-format.js';

const DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export class ShowtimePricesDto {
    @ApiProperty({ example: 800, description: 'Standard seat, in US cents' })
    @IsInt()
    @Min(1)
    standardCents: number;

    @ApiProperty({ example: 1200, description: 'Premium seat or sofa, in US cents' })
    @IsInt()
    @Min(1)
    premiumCents: number;
}

export class CreateShowtimeDto extends ShowtimePricesDto {
    @ApiProperty({ example: 1 })
    @IsInt()
    @Min(1)
    movieId: number;

    @ApiProperty({ example: 1 })
    @IsInt()
    @Min(1)
    hallId: number;

    @ApiProperty({ example: '2026-12-05', description: 'Cinema (Kyiv) date' })
    @Matches(DATE, { message: 'date must be YYYY-MM-DD' })
    date: string;

    @ApiProperty({ example: '19:30', description: 'Cinema (Kyiv) time' })
    @Matches(TIME, { message: 'time must be HH:mm' })
    time: string;

    @ApiProperty({ enum: FORMAT_LABEL_LIST, example: '2D' })
    @IsIn(FORMAT_LABEL_LIST)
    format: FormatLabel;

    @ApiProperty({ example: 'Original · UA subs' })
    @IsString()
    @Length(1, 40)
    language: string;
}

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

export class CopyDayDto {
    @ApiProperty({ example: '2026-12-05', description: 'Copy showtimes of this day...' })
    @Matches(DATE, { message: 'from must be YYYY-MM-DD' })
    from: string;

    @ApiProperty({ example: '2026-12-06', description: '...to this day, at the same times' })
    @Matches(DATE, { message: 'to must be YYYY-MM-DD' })
    to: string;
}
