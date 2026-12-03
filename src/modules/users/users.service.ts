import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';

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
}
