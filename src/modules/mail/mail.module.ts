import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { mailConfig } from '../../config/index.js';
import { MailProcessor } from './mail.processor.js';
import { MailQueue } from './mail.queue.js';
import { MailService } from './mail.service.js';

@Module({
    imports: [ConfigModule.forFeature(mailConfig), BullModule.registerQueue({ name: 'mail' })],
    providers: [MailService, MailQueue, MailProcessor],
    exports: [MailQueue],
})
export class MailModule {}
