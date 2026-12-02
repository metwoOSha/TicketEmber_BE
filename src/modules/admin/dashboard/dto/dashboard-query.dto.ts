import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';

export const PERIODS = ['today', 'week', 'month'] as const;
export type Period = (typeof PERIODS)[number];

export class DashboardQueryDto {
    @ApiPropertyOptional({ enum: PERIODS, default: 'today' })
    @IsOptional()
    @IsIn(PERIODS)
    period: Period = 'today';
}
