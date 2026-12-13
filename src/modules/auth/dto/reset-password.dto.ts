import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength, MinLength } from 'class-validator';

export class ResetPasswordDto {
    @ApiProperty({ example: '4f1c…', description: 'The token from the emailed link' })
    @IsString()
    @IsNotEmpty()
    token: string;

    @ApiProperty({ example: 'new-strong-password' })
    @IsString()
    @MinLength(8)
    @MaxLength(72)
    password: string;
}
