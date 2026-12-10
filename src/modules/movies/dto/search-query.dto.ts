import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsString, Length } from 'class-validator';

export class SearchQueryDto {
    @ApiProperty({ example: 'matrix', description: 'Part of a movie title' })
    @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
    @IsString()
    @Length(2, 100)
    q: string;
}
