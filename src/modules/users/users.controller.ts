import { Body, Controller, Get, Patch, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import type { AuthUser } from '../auth/auth.types.js';
import { UsersService } from './users.service.js';
import { UpdateMeDto } from './dto/update-me.dto.js';

@ApiTags('users')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('users')
export class UsersController {
    constructor(private readonly usersService: UsersService) {}

    @Get('me')
    @ApiOperation({ summary: 'My profile' })
    getMe(@CurrentUser() user: AuthUser) {
        return this.usersService.getProfile(user.id);
    }

    @Patch('me')
    @ApiOperation({ summary: 'Change my name' })
    updateMe(@CurrentUser() user: AuthUser, @Body() dto: UpdateMeDto) {
        return this.usersService.updateName(user.id, dto.name);
    }
}
