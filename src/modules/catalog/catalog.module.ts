import { Module } from '@nestjs/common';
import { MoviesModule } from '../movies/movies.module.js';
import { CatalogService } from './catalog.service.js';

@Module({
    imports: [MoviesModule],
    providers: [CatalogService],
})
export class CatalogModule {}
