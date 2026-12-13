import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { ConfigModule } from '@nestjs/config';
import { Test, type TestingModule } from '@nestjs/testing';
import { vi } from 'vitest';
import { appConfig, databaseConfig } from '../src/config/index.js';
import { AuthModule } from '../src/modules/auth/auth.module.js';
import { AuthService } from '../src/modules/auth/auth.service.js';
import { MailQueue } from '../src/modules/mail/mail.queue.js';
import type { Mail } from '../src/modules/mail/mail.service.js';
import { PrismaModule } from '../src/prisma/prisma.module.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { RedisModule } from '../src/redis/redis.module.js';
import { RedisService } from '../src/redis/redis.service.js';

const mailQueue = { add: vi.fn(async (_mail: Mail) => {}) };

describe('Auth: forgot and reset password', () => {
    let moduleRef: TestingModule;
    let prisma: PrismaService;
    let redis: RedisService;
    let authService: AuthService;

    const email = `reset-${Date.now()}@test.local`;
    const oldPassword = 'old-password-1';
    let userId: string;

    function lastToken() {
        const mail = mailQueue.add.mock.calls.at(-1)?.[0];
        const token = mail ? /reset\?token=([0-9a-f]+)/.exec(mail.text)?.[1] : undefined;
        if (!token) throw new Error('No reset email was queued');
        return token;
    }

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
        })
            .overrideProvider(MailQueue)
            .useValue(mailQueue)
            .compile();
        await moduleRef.init();

        prisma = moduleRef.get(PrismaService);
        redis = moduleRef.get(RedisService);
        authService = moduleRef.get(AuthService);

        userId = (await authService.register({ email, password: oldPassword })).id;
    });

    beforeEach(() => {
        mailQueue.add.mockClear();
    });

    afterAll(async () => {
        const hashes = await redis.getSet(`refresh-tokens:${userId}`);
        await redis.del(...hashes.map((hash) => `refresh:${hash}`), `refresh-tokens:${userId}`, `reset-token:${userId}`);

        await prisma.user.delete({ where: { id: userId } });
        await moduleRef.close();
    });

    it('sends nothing for an email that is not registered, without telling so', async () => {
        await expect(authService.forgotPassword('nobody-here@test.local')).resolves.toBeUndefined();
        expect(mailQueue.add).not.toHaveBeenCalled();
    });

    it('emails a link to the reset page', async () => {
        await authService.forgotPassword(email);

        expect(mailQueue.add).toHaveBeenCalledTimes(1);
        const mail = mailQueue.add.mock.calls[0][0];
        expect(mail.to).toBe(email);
        expect(mail.text).toMatch(/^http:\/\/localhost:3000\/reset\?token=[0-9a-f]{64}$/m);
        expect(mail.html).toContain('/reset?token=');
    });

    it('sets the new password once, logs out every device and logs the user in', async () => {
        const laptop = await authService.login({ email, password: oldPassword });
        await authService.forgotPassword(email);
        const token = lastToken();

        const tokens = await authService.resetPassword({ token, password: 'brand-new-pass-3' });

        expect(tokens).toEqual({ accessToken: expect.any(String), refreshToken: expect.any(String) });
        await expect(authService.refresh(laptop.refreshToken)).rejects.toBeInstanceOf(UnauthorizedException);
        await expect(authService.login({ email, password: oldPassword })).rejects.toBeInstanceOf(UnauthorizedException);
        await expect(authService.login({ email, password: 'brand-new-pass-3' })).resolves.toHaveProperty('accessToken');

        await expect(authService.resetPassword({ token, password: 'another-pass-4' })).rejects.toBeInstanceOf(BadRequestException);
    });

    it('a newer link replaces the older one', async () => {
        await authService.forgotPassword(email);
        const older = lastToken();
        await authService.forgotPassword(email);
        const newer = lastToken();

        await expect(authService.resetPassword({ token: older, password: 'older-link-pass' })).rejects.toBeInstanceOf(BadRequestException);
        await expect(authService.resetPassword({ token: newer, password: 'newer-link-pass' })).resolves.toHaveProperty('accessToken');
    });

    it('rejects a made-up token', async () => {
        await expect(authService.resetPassword({ token: 'f'.repeat(64), password: 'whatever-pass' })).rejects.toBeInstanceOf(
            BadRequestException
        );
    });
});
