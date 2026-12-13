import { InjectQueue } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import { Queue } from 'bullmq';
import type { Mail } from './mail.service.js';

@Injectable()
export class MailQueue {
    constructor(@InjectQueue('mail') private readonly queue: Queue<Mail>) {}

    async add(mail: Mail) {
        await this.queue.add('send', mail, {
            attempts: 5,
            backoff: { type: 'exponential', delay: 30_000 },
            removeOnComplete: true,
            removeOnFail: 100,
        });
    }
}
