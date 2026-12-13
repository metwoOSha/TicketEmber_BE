import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { type Mail, MailService } from './mail.service.js';

@Processor('mail')
export class MailProcessor extends WorkerHost {
    constructor(private readonly mailService: MailService) {
        super();
    }

    async process(job: Job<Mail>) {
        await this.mailService.send(job.data);
    }
}
