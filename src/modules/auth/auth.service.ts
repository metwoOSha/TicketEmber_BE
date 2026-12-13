import { BadRequestException, ConflictException, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { UsersService } from '../users/users.service.js';
import { RegisterDto } from './dto/register.dto.js';
import * as argon2 from 'argon2';
import { JwtService } from '@nestjs/jwt';
import { LoginDto } from './dto/login.dto.js';
import { RedisService } from '../../redis/redis.service.js';
import { createHash, randomBytes } from 'node:crypto';
import { Role } from '../../generated/prisma/enums.js';
import { ChangePasswordDto } from './dto/change-password.dto.js';
import { ResetPasswordDto } from './dto/reset-password.dto.js';
import { MailQueue } from '../mail/mail.queue.js';
import { type AppConfig, appConfig } from '../../config/index.js';
import { resetPasswordEmail } from './reset-email.js';

const REFRESH_TTL_SECONDS = 7 * 24 * 60 * 60;
const RESET_TTL_SECONDS = 30 * 60;

@Injectable()
export class AuthService {
    constructor(
        private readonly usersService: UsersService,
        private readonly jwtService: JwtService,
        private readonly redis: RedisService,
        private readonly mailQueue: MailQueue,
        @Inject(appConfig.KEY) private readonly app: AppConfig
    ) {}

    async register(dto: RegisterDto) {
        const existUser = await this.usersService.findByEmail(dto.email);

        if (existUser) {
            throw new ConflictException('Email is already registered');
        }

        const passwordHash = await argon2.hash(dto.password);

        const user = await this.usersService.create(dto.email, passwordHash, dto.name);

        return { id: user.id, email: user.email, name: user.name, role: user.role };
    }

    async login(dto: LoginDto) {
        const user = await this.usersService.findByEmail(dto.email);

        if (!user || !(await argon2.verify(user.passwordHash, dto.password))) {
            throw new UnauthorizedException('Invalid credentials');
        }

        return this.issueTokens(user);
    }

    async refresh(refreshToken: string) {
        const hash = this.hashToken(refreshToken);

        const userId = await this.redis.get(`refresh:${hash}`);

        if (!userId) {
            throw new UnauthorizedException('Invalid refresh token');
        }

        await this.redis.del(`refresh:${hash}`);
        await this.redis.removeFromSet(this.userTokensKey(userId), hash);

        const user = await this.usersService.findById(userId);

        if (!user) {
            throw new UnauthorizedException('Invalid refresh token');
        }

        return this.issueTokens(user);
    }

    async logout(refreshToken: string) {
        const hash = this.hashToken(refreshToken);
        const userId = await this.redis.get(`refresh:${hash}`);

        await this.redis.del(`refresh:${hash}`);

        if (userId) {
            await this.redis.removeFromSet(this.userTokensKey(userId), hash);
        }
    }

    /** Change the password and log out every other device. The caller gets a fresh token pair to stay logged in. */
    async changePassword(userId: string, dto: ChangePasswordDto) {
        const user = await this.usersService.findById(userId);

        if (!user) {
            throw new UnauthorizedException('User not found');
        }

        // 400, not 401: the session is fine, only the typed password is wrong
        if (!(await argon2.verify(user.passwordHash, dto.currentPassword))) {
            throw new BadRequestException('Current password is wrong');
        }

        if (dto.currentPassword === dto.newPassword) {
            throw new BadRequestException('New password must be different from the current one');
        }

        await this.usersService.updatePasswordHash(user.id, await argon2.hash(dto.newPassword));
        await this.revokeAllRefreshTokens(user.id);

        return this.issueTokens(user);
    }

    async forgotPassword(email: string) {
        const user = await this.usersService.findByEmail(email);

        if (!user) return;

        const token = randomBytes(32).toString('hex');
        const hash = this.hashToken(token);
        const previous = await this.redis.get(this.resetKey(user.id));

        if (previous) {
            await this.redis.del(`reset:${previous}`);
        }

        await this.redis.set(`reset:${hash}`, user.id, RESET_TTL_SECONDS);
        await this.redis.set(this.resetKey(user.id), hash, RESET_TTL_SECONDS);
        await this.mailQueue.add(resetPasswordEmail(user.email, `${this.app.frontendUrl}/reset?token=${token}`));
    }

    async resetPassword(dto: ResetPasswordDto) {
        const userId = await this.redis.take(`reset:${this.hashToken(dto.token)}`);
        const user = userId ? await this.usersService.findById(userId) : null;

        if (!user) {
            throw new BadRequestException('This reset link is invalid or has expired. Ask for a new one.');
        }

        await this.redis.del(this.resetKey(user.id));
        await this.usersService.updatePasswordHash(user.id, await argon2.hash(dto.password));
        await this.revokeAllRefreshTokens(user.id);

        return this.issueTokens(user);
    }

    private resetKey(userId: string): string {
        return `reset-token:${userId}`;
    }

    /** Every refresh token of the user stops working. Access tokens still live until they expire (15 minutes). */
    private async revokeAllRefreshTokens(userId: string) {
        const key = this.userTokensKey(userId);
        const hashes = await this.redis.getSet(key);

        await this.redis.del(...hashes.map((hash) => `refresh:${hash}`), key);
    }

    /** Set of hashes of the user's refresh tokens, to revoke them all at once */
    private userTokensKey(userId: string): string {
        return `refresh-tokens:${userId}`;
    }

    private hashToken(token: string): string {
        return createHash('sha256').update(token).digest('hex');
    }

    private async createRefreshToken(userId: string): Promise<string> {
        const token = randomBytes(32).toString('hex');
        const hash = this.hashToken(token);

        await this.redis.set(`refresh:${hash}`, userId, REFRESH_TTL_SECONDS);
        await this.redis.addToSet(this.userTokensKey(userId), hash, REFRESH_TTL_SECONDS);

        return token;
    }

    private async issueTokens(user: { id: string; role: Role }) {
        const accessToken = await this.jwtService.signAsync({ sub: user.id, role: user.role });
        const refreshToken = await this.createRefreshToken(user.id);

        return { accessToken, refreshToken };
    }
}
