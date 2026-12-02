import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, MaxLength, Min } from 'class-validator';

export const ORDER_FILTERS = ['all', 'pending', 'paid', 'expired', 'cancelled', 'failed'] as const;
export type OrderFilterStatus = (typeof ORDER_FILTERS)[number];

export class FindOrdersQueryDto {
    @ApiPropertyOptional({ enum: ORDER_FILTERS, default: 'all' })
    @IsOptional()
    @IsIn(ORDER_FILTERS)
    status: OrderFilterStatus = 'all';

    @ApiPropertyOptional({ example: '5D3E', description: 'Order code, email or movie title' })
    @IsOptional()
    @IsString()
    @MaxLength(100)
    q?: string;

    @ApiPropertyOptional({ enum: ['created', 'total'], default: 'created' })
    @IsOptional()
    @IsIn(['created', 'total'])
    sort: 'created' | 'total' = 'created';

    @ApiPropertyOptional({ example: 1, default: 1 })
    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1)
    page: number = 1;
}
