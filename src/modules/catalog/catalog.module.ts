import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { MoviesModule } from '../movies/movies.module.js';
import { CatalogProcessor } from './catalog.processor.js';
import { CatalogService } from './catalog.service.js';

@Module({
    imports: [BullModule.registerQueue({ name: 'catalog' }), MoviesModule],
    providers: [CatalogService, CatalogProcessor],
})
export class CatalogModule {}
