import { ConfigModule } from '@nestjs/config';
import { Test, type TestingModule } from '@nestjs/testing';
import { addDays, cinemaDate, cinemaTime } from '../src/common/utils/cinema-time.js';
import { databaseConfig } from '../src/config/index.js';
import { MovieStatus } from '../src/generated/prisma/enums.js';
import { MoviesModule } from '../src/modules/movies/movies.module.js';
import { MoviesService } from '../src/modules/movies/movies.service.js';
import { TmdbService } from '../src/modules/movies/tmdb.service.js';
import { PrismaModule } from '../src/prisma/prisma.module.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

describe('MoviesService.findShowing', () => {
    let moduleRef: TestingModule;
    let prisma: PrismaService;
    let moviesService: MoviesService;
    let hallId: number;
    const movieIds: number[] = [];

    const day = addDays(cinemaDate(new Date()), 5);
    const tag = `Showing ${Date.now()}`;

    async function movie(name: string, status: MovieStatus, showtimes: [string, string][]) {
        const created = await prisma.movie.create({ data: { title: `${tag} ${name}`, runtimeMinutes: 100, status } });
        movieIds.push(created.id);

        for (const [date, time] of showtimes) {
            const startsAt = cinemaTime(date, time);
            await prisma.screening.create({
                data: {
                    movieId: created.id,
                    hallId,
                    startsAt,
                    endsAt: new Date(startsAt.getTime() + 2 * 60 * 60 * 1000),
                    standardPrice: 10000,
                    premiumPrice: 20000,
                },
            });
        }
    }

    beforeAll(async () => {
        if (!process.env['DATABASE_URL']?.includes('_test')) {
            throw new Error('Refusing to run: DATABASE_URL is not a test database');
        }

        moduleRef = await Test.createTestingModule({
            imports: [ConfigModule.forRoot({ isGlobal: true, load: [databaseConfig] }), PrismaModule, MoviesModule],
        })
            .overrideProvider(TmdbService)
            .useValue({})
            .compile();
        await moduleRef.init();

        prisma = moduleRef.get(PrismaService);
        moviesService = moduleRef.get(MoviesService);
        hallId = (await prisma.hall.findFirstOrThrow({ where: { name: 'Small Hall' } })).id;

        await movie('A on the day', MovieStatus.NOW, [
            [day, '18:00'],
            [day, '21:00'],
            [addDays(day, 1), '12:00'],
        ]);
        await movie('B next day', MovieStatus.NOW, [
            [addDays(day, 1), '15:00'],
            [addDays(day, 1), '12:00'],
            [addDays(day, 2), '12:00'],
        ]);
        await movie('C nothing planned', MovieStatus.NOW, []);
        await movie('D coming soon', MovieStatus.SOON, []);
        await movie('E early premiere', MovieStatus.SOON, [[day, '20:00']]);
    });

    afterAll(async () => {
        await prisma.screening.deleteMany({ where: { movieId: { in: movieIds } } });
        await prisma.movie.deleteMany({ where: { id: { in: movieIds } } });
        await moduleRef.close();
    });

    async function showing() {
        const movies = await moviesService.findShowing(day);
        return movies.filter((m) => m.title.startsWith(tag));
    }

    it('shows every movie in release, the ones with sessions on the day first', async () => {
        const movies = await showing();

        expect(movies.map((m) => [m.title.slice(tag.length + 1), m.sessionsDate])).toEqual([
            ['A on the day', day],
            ['E early premiere', day],
            ['B next day', addDays(day, 1)],
            ['C nothing planned', null],
        ]);
    });

    it('gives the sessions of the picked day, or of the next day that has any', async () => {
        const [a, , b, c] = await showing();

        expect(a.sessions.map((s) => s.startsAt)).toEqual([cinemaTime(day, '18:00'), cinemaTime(day, '21:00')]);
        expect(b.sessions.map((s) => s.startsAt)).toEqual([cinemaTime(addDays(day, 1), '12:00'), cinemaTime(addDays(day, 1), '15:00')]);
        expect(c.sessions).toEqual([]);
    });
});
