import { BadRequestException, NotFoundException, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test, type TestingModule } from '@nestjs/testing';
import { databaseConfig } from '../src/config/index.js';
import { UpdateMeDto } from '../src/modules/users/dto/update-me.dto.js';
import { UsersModule } from '../src/modules/users/users.module.js';
import { UsersService } from '../src/modules/users/users.service.js';
import { PrismaModule } from '../src/prisma/prisma.module.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

describe('Users: my profile', () => {
    let moduleRef: TestingModule;
    let prisma: PrismaService;
    let usersService: UsersService;
    let userId: string;

    /** The same pipe as in main.ts */
    const pipe = new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true });
    const validate = (body: unknown) => pipe.transform(body, { type: 'body', metatype: UpdateMeDto }) as Promise<UpdateMeDto>;

    beforeAll(async () => {
        if (!process.env['DATABASE_URL']?.includes('_test')) {
            throw new Error('Refusing to run: DATABASE_URL is not a test database');
        }

        moduleRef = await Test.createTestingModule({
            imports: [ConfigModule.forRoot({ isGlobal: true, load: [databaseConfig] }), PrismaModule, UsersModule],
        }).compile();
        await moduleRef.init();

        prisma = moduleRef.get(PrismaService);
        usersService = moduleRef.get(UsersService);

        const user = await usersService.create(`me-${Date.now()}@test.local`, 'not-a-real-hash');
        userId = user.id;
    });

    afterAll(async () => {
        await prisma.user.delete({ where: { id: userId } });
        await moduleRef.close();
    });

    it('returns my profile without the password hash', async () => {
        const profile = await usersService.getProfile(userId);

        expect(profile).toMatchObject({ id: userId, name: null, role: 'USER' });
        expect(profile).not.toHaveProperty('passwordHash');
    });

    it('answers 404 for a user that does not exist', async () => {
        await expect(usersService.getProfile('00000000-0000-4000-8000-000000000000')).rejects.toBeInstanceOf(NotFoundException);
    });

    it('changes my name, trimmed', async () => {
        const dto = await validate({ name: ' Dima ' });
        const profile = await usersService.updateName(userId, dto.name);

        expect(profile.name).toBe('Dima');
        expect(profile).not.toHaveProperty('passwordHash');
    });

    it('rejects an empty, a too long or a missing name', async () => {
        for (const body of [{ name: '   ' }, { name: 'x'.repeat(61) }, {}]) {
            await expect(validate(body)).rejects.toBeInstanceOf(BadRequestException);
        }
    });
});
