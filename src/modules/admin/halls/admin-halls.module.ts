import { Module } from '@nestjs/common';
import { AdminHallsController } from './admin-halls.controller.js';
import { AdminHallsService } from './admin-halls.service.js';

@Module({
    controllers: [AdminHallsController],
    providers: [AdminHallsService],
})
export class AdminHallsModule {}
