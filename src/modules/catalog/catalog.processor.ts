import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { CatalogService } from './catalog.service.js';

@Processor('catalog')
export class CatalogProcessor extends WorkerHost {
    constructor(private readonly catalogService: CatalogService) {
        super();
    }

    async process(job: Job) {
        if (job.name === 'sync-movies') {
            await this.catalogService.syncMovies();
            await this.catalogService.fillSchedule();
        }

        if (job.name === 'fill-schedule') {
            await this.catalogService.fillSchedule();
        }
    }
}
