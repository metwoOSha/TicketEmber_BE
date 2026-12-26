import { getQueueToken } from '@nestjs/bullmq';
import { ConfigModule } from '@nestjs/config';
import { Test, type TestingModule } from '@nestjs/testing';
import { databaseConfig } from '../src/config/index.js';
import { MovieStatus, ScreeningSeatStatus, ScreeningStatus } from '../src/generated/prisma/enums.js';
import { CatalogService } from '../src/modules/catalog/catalog.service.js';
import { MoviesModule } from '../src/modules/movies/movies.module.js';
import { TmdbService } from '../src/modules/movies/tmdb.service.js';
import { createScreeningSeats } from '../src/modules/screenings/screening-seats.js';
import { PrismaModule } from '../src/prisma/prisma.module.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

const BASE = 900_000_000 + (Date.now() % 1_000_000) * 100;
const tmdbIds = Array.from({ length: 40 }, (_, index) => BASE + index);

const listed = (ids: number[]) => ids.map((id, index) => ({ id, popularity: 1000 - index, release_date: '2027-03-01' }));

const nowPlaying = listed(tmdbIds.slice(0, 20));
const upcoming = listed(tmdbIds.slice(20, 30));

const tmdb = {
    getList: vi.fn(async (list: 'now_playing' | 'upcoming') => (list === 'now_playing' ? nowPlaying : upcoming)),
    getMovie: vi.fn(async (id: number) => {
        if (!tmdbIds.includes(id)) throw new Error(`Not a test movie ${id}`);
        return {
            id,
            title: `Catalog ${id}`,
            overview: '',
            runtime: 110,
            poster_path: null,
            release_date: '2026-11-01',
            genres: [],
            vote_average: 7,
            original_language: 'en',
        };
    }),
    ageRating: () => null,
    trailerKey: () => null,
};

describe('CatalogService.syncMovies', () => {
    let moduleRef: TestingModule;
    let prisma: PrismaService;
    let catalog: CatalogService;
    let hallId: number;

    async function saved(tmdbId: number, status: MovieStatus) {
        return await prisma.movie.create({ data: { tmdbId, title: `Catalog ${tmdbId}`, runtimeMinutes: 110, status } });
    }

    async function session(movieId: number, sold: boolean) {
        const startsAt = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
        const prices = { standardPrice: 10000, premiumPrice: 20000 };

        return await prisma.$transaction(async (tx) => {
            const screening = await tx.screening.create({
                data: { movieId, hallId, startsAt, endsAt: new Date(startsAt.getTime() + 2 * 60 * 60 * 1000), ...prices },
            });
            await createScreeningSeats(tx, screening.id, hallId, prices);

            if (sold) {
                const seat = await tx.screeningSeat.findFirstOrThrow({ where: { screeningId: screening.id } });
                await tx.screeningSeat.update({ where: { id: seat.id }, data: { status: ScreeningSeatStatus.SOLD } });
            }

            return screening;
        });
    }

    async function statusOf(tmdbId: number) {
        return (await prisma.movie.findUniqueOrThrow({ where: { tmdbId } })).status;
    }

    beforeAll(async () => {
        if (!process.env['DATABASE_URL']?.includes('_test')) {
            throw new Error('Refusing to run: DATABASE_URL is not a test database');
        }

        moduleRef = await Test.createTestingModule({
            imports: [ConfigModule.forRoot({ isGlobal: true, load: [databaseConfig] }), PrismaModule, MoviesModule],
            providers: [CatalogService, { provide: getQueueToken('catalog'), useValue: {} }],
        })
            .overrideProvider(TmdbService)
            .useValue(tmdb)
            .compile();
        await moduleRef.init();

        prisma = moduleRef.get(PrismaService);
        catalog = moduleRef.get(CatalogService);
        hallId = (await prisma.hall.findFirstOrThrow({ where: { name: 'Small Hall' } })).id;
    });

    afterAll(async () => {
        const movies = await prisma.movie.findMany({ where: { tmdbId: { in: tmdbIds } }, select: { id: true } });
        const movieIds = movies.map((movie) => movie.id);

        await prisma.screening.deleteMany({ where: { movieId: { in: movieIds } } });
        await prisma.movie.deleteMany({ where: { id: { in: movieIds } } });
        await moduleRef.close();
    });

    it('keeps the top movies and archives the rest', async () => {
        const dropped = await saved(tmdbIds[10], MovieStatus.NOW);
        const oldSoon = await saved(tmdbIds[29], MovieStatus.SOON);
        const freeSession = await session(dropped.id, false);

        await catalog.syncMovies();

        const active = await prisma.movie.findMany({
            where: { tmdbId: { in: tmdbIds }, status: { in: [MovieStatus.NOW, MovieStatus.SOON] } },
        });

        expect(active.filter((movie) => movie.status === MovieStatus.NOW)).toHaveLength(5);
        expect(active.filter((movie) => movie.status === MovieStatus.SOON)).toHaveLength(4);
        expect(await statusOf(dropped.tmdbId!)).toBe(MovieStatus.ARCHIVED);
        expect(await statusOf(oldSoon.tmdbId!)).toBe(MovieStatus.ARCHIVED);

        const cancelled = await prisma.screening.findUniqueOrThrow({ where: { id: freeSession.id } });
        expect(cancelled.status).toBe(ScreeningStatus.CANCELLED);
    });

    it('keeps a movie with tickets sold for a future session', async () => {
        const popular = await saved(tmdbIds[35], MovieStatus.NOW);
        const soldSession = await session(popular.id, true);

        await catalog.syncMovies();

        expect(await statusOf(popular.tmdbId!)).toBe(MovieStatus.NOW);
        const kept = await prisma.screening.findUniqueOrThrow({ where: { id: soldSession.id } });
        expect(kept.status).toBe(ScreeningStatus.ACTIVE);
    });

    it('puts a coming soon movie on sale when it is in the top now playing', async () => {
        await prisma.movie.update({ where: { tmdbId: tmdbIds[1] }, data: { status: MovieStatus.SOON } });

        await catalog.syncMovies();

        expect(await statusOf(tmdbIds[1])).toBe(MovieStatus.NOW);
    });

    it('brings an archived movie back when it is in the top again', async () => {
        await prisma.movie.update({ where: { tmdbId: tmdbIds[0] }, data: { status: MovieStatus.ARCHIVED } });

        await catalog.syncMovies();

        expect(await statusOf(tmdbIds[0])).toBe(MovieStatus.NOW);
    });
});
