import { Controller, Get } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';

@ApiExcludeController()
@Controller('ping')
export class PingController {
    @Get()
    ping() {
        return { status: 'alive' };
    }
}
