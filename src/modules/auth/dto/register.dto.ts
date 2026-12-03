import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsOptional, IsString, Length, MaxLength, MinLength } from 'class-validator';

export class RegisterDto {
    @ApiProperty({ example: 'user@example.com' })
    @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
    @IsEmail()
    email: string;

    @ApiProperty({ example: 'qwerty123' })
    @IsString()
    @MinLength(8)
    @MaxLength(72)
    password: string;

    @ApiPropertyOptional({ example: 'Dmytro' })
    @IsOptional()
    @Transform(({ value }) => (typeof value === 'string' ? value.trim() || undefined : value))
    @IsString()
    @Length(1, 60)
    name?: string;
}
