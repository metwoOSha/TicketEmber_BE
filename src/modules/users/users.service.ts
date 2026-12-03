import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';

/** What a user may see about themselves: never the password hash */
const PROFILE_SELECT = { id: true, email: true, name: true, role: true, createdAt: true } as const;

@Injectable()
export class UsersService {
    constructor(private readonly prismaService: PrismaService) {}

    async findByEmail(email: string) {
        return await this.prismaService.user.findUnique({ where: { email } });
    }

    async create(email: string, passwordHash: string, name?: string) {
        return await this.prismaService.user.create({
            data: {
                email,
                passwordHash,
                name,
            },
        });
    }

    async findById(id: string) {
        return await this.prismaService.user.findUnique({ where: { id } });
    }

    async updatePasswordHash(id: string, passwordHash: string) {
        await this.prismaService.user.update({ where: { id }, data: { passwordHash } });
    }

    async getProfile(id: string) {
        const user = await this.prismaService.user.findUnique({ where: { id }, select: PROFILE_SELECT });

        if (!user) {
            throw new NotFoundException('User not found');
        }

        return user;
    }

    async updateName(id: string, name: string) {
        return await this.prismaService.user.update({
            where: { id },
            data: { name },
            select: PROFILE_SELECT,
        });
    }
}
