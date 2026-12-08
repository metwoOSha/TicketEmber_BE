import { Module } from '@nestjs/common';
import { FakepayService } from './fakepay.service.js';

@Module({
    providers: [FakepayService],
    exports: [FakepayService],
})
export class PaymentsModule {}
