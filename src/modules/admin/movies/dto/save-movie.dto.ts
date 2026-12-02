import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsArray, IsDate, IsIn, IsInt, IsOptional, IsString, Length, Max, MaxLength, Min } from 'class-validator';

export const MOVIE_STATUSES = ['now', 'soon', 'archived'] as const;
export type MovieStatusValue = (typeof MOVIE_STATUSES)[number];

export class SaveMovieDto {
    @ApiProperty({ example: 'The Matrix' })
    @IsString()
    @Length(1, 200)
    title: string;

    @ApiProperty({ example: 136 })
    @IsInt()
    @Min(1)
    @Max(600)
    durationMin: number;

    @ApiPropertyOptional({ example: 1999 })
    @IsOptional()
    @IsInt()
    @Min(1888)
    @Max(2100)
    year?: number;

    @ApiPropertyOptional({ example: '16+' })
    @IsOptional()
    @IsString()
    @MaxLength(8)
    ageRating?: string;

    @ApiProperty({ enum: MOVIE_STATUSES, example: 'now' })
    @IsIn(MOVIE_STATUSES)
    status: MovieStatusValue;

    @ApiPropertyOptional({ example: '2026-12-18T00:00:00.000Z', description: 'When a "soon" movie opens' })
    @IsOptional()
    @Type(() => Date)
    @IsDate()
    opensAt?: Date;

    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    @MaxLength(2000)
    overview?: string;

    @ApiPropertyOptional({ example: 'vKQi3bBA1y8', description: 'YouTube video key' })
    @IsOptional()
    @IsString()
    @MaxLength(32)
    trailerKey?: string;

    @ApiProperty({ example: 'en' })
    @IsString()
    @Length(2, 8)
    originalLanguage: string;

    @ApiProperty({ example: ['Action', 'Sci-Fi'] })
    @IsArray()
    @IsString({ each: true })
    @MaxLength(40, { each: true })
    genres: string[];
}
