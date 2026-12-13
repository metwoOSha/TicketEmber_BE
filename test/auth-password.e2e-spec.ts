import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { ConfigModule } from '@nestjs/config';
import { Test, type TestingModule } from '@nestjs/testing';
import { appConfig, databaseConfig } from '../src/config/index.js';
import { AuthModule } from '../src/modules/auth/auth.module.js';
import { AuthService } from '../src/modules/auth/auth.service.js';
import { PrismaModule } from '../src/prisma/prisma.module.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { RedisModule } from '../src/redis/redis.module.js';
import { RedisService } from '../src/redis/redis.service.js';

describe('Auth: change password', () => {
    let moduleRef: TestingModule;
    let prisma: PrismaService;
    let authService: AuthService;

    const email = `password-${Date.now()}@test.local`;
    const oldPassword = 'old-password-1';
    const newPassword = 'new-password-2';
    let userId: string;

    beforeAll(async () => {
        if (!process.env['DATABASE_URL']?.includes('_test')) {
            throw new Error('Refusing to run: DATABASE_URL is not a test database');
        }

        moduleRef = await Test.createTestingModule({
            imports: [
                ConfigModule.forRoot({ isGlobal: true, load: [databaseConfig, appConfig] }),
                BullModule.forRoot({ connection: { url: process.env['REDIS_URL'] } }),
                PrismaModule,
                RedisModule,
                AuthModule,
            ],
        }).compile();
        await moduleRef.init();

        prisma = moduleRef.get(PrismaService);
        authService = moduleRef.get(AuthService);

        userId = (await authService.register({ email, password: oldPassword })).id;
    });

    afterAll(async () => {
        // Leave no refresh tokens of the test user in Redis
        const redis = moduleRef.get(RedisService);
        const hashes = await redis.getSet(`refresh-tokens:${userId}`);
        await redis.del(...hashes.map((hash) => `refresh:${hash}`), `refresh-tokens:${userId}`);

        await prisma.user.delete({ where: { id: userId } });
        await moduleRef.close();
    });

    it('rejects a wrong current password and the same password with 400', async () => {
        await expect(authService.changePassword(userId, { currentPassword: 'not-my-password', newPassword })).rejects.toBeInstanceOf(
            BadRequestException
        );
        await expect(authService.changePassword(userId, { currentPassword: oldPassword, newPassword: oldPassword })).rejects.toBeInstanceOf(
            BadRequestException
        );
    });

    it('changes the password, logs out every device and keeps the current one logged in', async () => {
        const laptop = await authService.login({ email, password: oldPassword });
        const phone = await authService.login({ email, password: oldPassword });

        const fresh = await authService.changePassword(userId, { currentPassword: oldPassword, newPassword });

        await expect(authService.refresh(laptop.refreshToken)).rejects.toBeInstanceOf(UnauthorizedException);
        await expect(authService.refresh(phone.refreshToken)).rejects.toBeInstanceOf(UnauthorizedException);
        await expect(authService.refresh(fresh.refreshToken)).resolves.toHaveProperty('accessToken');

        await expect(authService.login({ email, password: oldPassword })).rejects.toBeInstanceOf(UnauthorizedException);
        await expect(authService.login({ email, password: newPassword })).resolves.toHaveProperty('refreshToken');
    });

    it('keeps logout and refresh working for a single device', async () => {
        const session = await authService.login({ email, password: newPassword });
        const rotated = await authService.refresh(session.refreshToken);

        await expect(authService.refresh(session.refreshToken)).rejects.toBeInstanceOf(UnauthorizedException);

        await authService.logout(rotated.refreshToken);
        await expect(authService.refresh(rotated.refreshToken)).rejects.toBeInstanceOf(UnauthorizedException);
    });
});
