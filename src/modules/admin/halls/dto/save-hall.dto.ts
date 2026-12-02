import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
    ArrayMinSize,
    ArrayUnique,
    IsArray,
    IsIn,
    IsInt,
    IsObject,
    IsString,
    Length,
    Matches,
    Max,
    Min,
    ValidateIf,
    ValidateNested,
} from 'class-validator';
import { FORMAT_LABEL_LIST, type FormatLabel } from '../../../../common/utils/screening-format.js';
import { MAX_ROWS } from '../../../../common/utils/hall-layout.js';
import type { SeatKind } from '../admin-halls.mapper.js';

export class SofaRowDto {
    @ApiProperty({ example: 8, description: 'Sofas in the last row' })
    @IsInt()
    @Min(1)
    @Max(20)
    count: number;

    @ApiProperty({ example: [4], description: 'Sofa numbers an aisle comes after' })
    @IsArray()
    @IsInt({ each: true })
    @Min(1, { each: true })
    aisles: number[];
}

export class SaveHallDto {
    @ApiProperty({ example: 'Small Hall' })
    @IsString()
    @Length(1, 60)
    name: string;

    @ApiProperty({ example: 9, description: 'Rows, including the sofa row' })
    @IsInt()
    @Min(1)
    @Max(MAX_ROWS)
    rows: number;

    @ApiProperty({ example: 14, description: 'Seats in a regular row' })
    @IsInt()
    @Min(1)
    @Max(40)
    cols: number;

    @ApiProperty({ example: [7], description: 'Seat numbers an aisle comes after' })
    @IsArray()
    @ArrayUnique()
    @IsInt({ each: true })
    @Min(1, { each: true })
    aisles: number[];

    @ApiProperty({ example: ['E', 'F'] })
    @IsArray()
    @ArrayUnique()
    @Matches(/^[A-Z]$/, { each: true })
    premiumRows: string[];

    @ApiProperty({ type: SofaRowDto, nullable: true, description: 'null for a hall without sofas' })
    @ValidateIf((dto: SaveHallDto) => dto.sofaRow !== null)
    @IsObject()
    @ValidateNested()
    @Type(() => SofaRowDto)
    sofaRow: SofaRowDto | null;

    @ApiProperty({ example: ['2D', '3D'] })
    @IsArray()
    @ArrayMinSize(1)
    @ArrayUnique()
    @IsIn(FORMAT_LABEL_LIST, { each: true })
    formats: FormatLabel[];

    @ApiProperty({ example: { C7: 'blocked' }, description: 'Seats painted by hand' })
    @IsObject()
    overrides: Record<string, SeatKind>;
}
