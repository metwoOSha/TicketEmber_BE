import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { Queue } from 'bullmq';
import { MovieStatus, ScreeningSeatStatus, ScreeningStatus } from '../../generated/prisma/enums.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { MoviesService } from '../movies/movies.service.js';
import { TmdbService } from '../movies/tmdb.service.js';
import type { TmdbSearchMovie } from '../movies/tmdb.types.js';
import { addDays, CINEMA_TIME_ZONE, cinemaDate, cinemaDayRange } from '../../common/utils/cinema-time.js';
import { createScreeningSeats } from '../screenings/screening-seats.js';
import { FORMAT_PRICES, scheduleDay, type PlannedShowtime } from './schedule-day.js';

const NOW_SHOWING = 5;
const COMING_SOON = 4;
const SCHEDULE_DAYS = 7;

const mostPopular = (movies: TmdbSearchMovie[], count: number) => [...movies].sort((a, b) => b.popularity - a.popularity).slice(0, count);

@Injectable()
export class CatalogService implements OnApplicationBootstrap {
    private readonly logger = new Logger(CatalogService.name);

    constructor(
        private readonly prismaService: PrismaService,
        private readonly moviesService: MoviesService,
        private readonly tmdbService: TmdbService,
        @InjectQueue('catalog') private readonly catalogQueue: Queue
    ) {}

    async onApplicationBootstrap() {
        if (process.env['NODE_ENV'] === 'test') {
            return;
        }

        const opts = { removeOnComplete: true, removeOnFail: 50 };

        await this.catalogQueue.upsertJobScheduler(
            'sync-movies',
            { pattern: '0 4 * * *', tz: CINEMA_TIME_ZONE },
            { name: 'sync-movies', opts }
        );
        await this.catalogQueue.upsertJobScheduler(
            'fill-schedule',
            { pattern: '30 4 * * *', tz: CINEMA_TIME_ZONE },
            { name: 'fill-schedule', opts }
        );

        const synced = await this.prismaService.movie.count({ where: { tmdbId: { not: null }, status: MovieStatus.NOW } });
        const needsSync = synced === 0 || synced > NOW_SHOWING + COMING_SOON;
        await this.catalogQueue.add(needsSync ? 'sync-movies' : 'fill-schedule', {}, opts);
    }

    async syncMovies() {
        const [nowPlaying, upcoming] = await Promise.all([this.tmdbService.getList('now_playing'), this.tmdbService.getList('upcoming')]);

        await this.refreshSaved();

        const showing = mostPopular(nowPlaying, NOW_SHOWING);
        const comingSoon = mostPopular(upcoming, COMING_SOON);

        for (const movie of showing) {
            await this.add(movie.id, MovieStatus.NOW, null);
        }

        for (const movie of comingSoon) {
            await this.add(movie.id, MovieStatus.SOON, movie.release_date ? new Date(movie.release_date) : null);
        }

        await this.archiveGone([...showing, ...comingSoon].map((movie) => movie.id));
    }

    async fillSchedule() {
        await this.openReleased();

        const now = new Date();
        const today = cinemaDate(now);
        const [halls, movies] = await Promise.all([
            this.prismaService.hall.findMany({ select: { id: true, formats: true }, orderBy: { id: 'asc' } }),
            this.prismaService.movie.findMany({
                where: { status: MovieStatus.NOW },
                select: { id: true, runtimeMinutes: true },
                orderBy: { id: 'asc' },
            }),
        ]);

        for (let index = 0; index < SCHEDULE_DAYS; index++) {
            const day = addDays(today, index);
            const { from, to } = cinemaDayRange(day);

            const busy = await this.prismaService.screening.findMany({
                where: { startsAt: { gte: from, lt: to } },
                select: { hallId: true },
                distinct: ['hallId'],
            });
            const busyHalls = new Set(busy.map((screening) => screening.hallId));
            const freeHalls = halls.filter((hall) => !busyHalls.has(hall.id));

            const planned = scheduleDay(day, freeHalls, movies, index).filter((showtime) => showtime.startsAt > now);

            for (const showtime of planned) {
                await this.createShowtime(showtime);
            }
        }
    }

    private async refreshSaved() {
        const saved = await this.prismaService.movie.findMany({
            where: { tmdbId: { not: null }, status: { not: MovieStatus.ARCHIVED } },
            select: { id: true, tmdbId: true },
        });

        for (const movie of saved) {
            if (!movie.tmdbId) continue;
            try {
                await this.moviesService.refreshFromTmdb(movie.id, movie.tmdbId);
            } catch (error) {
                this.logger.warn(`Could not refresh movie ${movie.id}: ${String(error)}`);
            }
        }
    }

    private async add(tmdbId: number, status: MovieStatus, opensAt: Date | null) {
        try {
            const movie = await this.moviesService.importFromTmdb(tmdbId, status, opensAt);

            const goesOnSale = movie.status === MovieStatus.SOON && status === MovieStatus.NOW;

            if (movie.status === MovieStatus.ARCHIVED || goesOnSale) {
                await this.prismaService.movie.update({ where: { id: movie.id }, data: { status, opensAt } });
            }
        } catch (error) {
            this.logger.warn(`Could not import TMDB movie ${tmdbId}: ${String(error)}`);
        }
    }

    private async archiveGone(keptIds: number[]) {
        const now = new Date();
        const gone = await this.prismaService.movie.findMany({
            where: {
                status: { in: [MovieStatus.NOW, MovieStatus.SOON] },
                tmdbId: { notIn: keptIds },
                screenings: {
                    none: {
                        status: ScreeningStatus.ACTIVE,
                        startsAt: { gt: now },
                        seats: { some: { status: ScreeningSeatStatus.SOLD } },
                    },
                },
            },
            select: { id: true },
        });
        const ids = gone.map((movie) => movie.id);

        await this.prismaService.movie.updateMany({ where: { id: { in: ids } }, data: { status: MovieStatus.ARCHIVED } });
        await this.prismaService.screening.updateMany({
            where: {
                movieId: { in: ids },
                status: ScreeningStatus.ACTIVE,
                startsAt: { gt: now },
                seats: { none: { status: { not: ScreeningSeatStatus.FREE } } },
            },
            data: { status: ScreeningStatus.CANCELLED },
        });
    }

    private async openReleased() {
        await this.prismaService.movie.updateMany({
            where: { status: MovieStatus.SOON, tmdbId: null, opensAt: { lte: new Date() } },
            data: { status: MovieStatus.NOW },
        });
    }

    private async createShowtime(showtime: PlannedShowtime) {
        const prices = {
            standardPrice: FORMAT_PRICES[showtime.format].standard,
            premiumPrice: FORMAT_PRICES[showtime.format].premium,
        };

        await this.prismaService.$transaction(async (tx) => {
            const screening = await tx.screening.create({ data: { ...showtime, ...prices } });
            await createScreeningSeats(tx, screening.id, showtime.hallId, prices);
        });
    }
}
