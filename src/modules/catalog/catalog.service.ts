import { Injectable, Logger } from '@nestjs/common';
import { MovieStatus, ScreeningSeatStatus, ScreeningStatus } from '../../generated/prisma/enums.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { MoviesService } from '../movies/movies.service.js';
import { TmdbService } from '../movies/tmdb.service.js';
import type { TmdbSearchMovie } from '../movies/tmdb.types.js';

const NOW_SHOWING = 8;
const COMING_SOON = 6;

const mostPopular = (movies: TmdbSearchMovie[], count: number) => [...movies].sort((a, b) => b.popularity - a.popularity).slice(0, count);

@Injectable()
export class CatalogService {
    private readonly logger = new Logger(CatalogService.name);

    constructor(
        private readonly prismaService: PrismaService,
        private readonly moviesService: MoviesService,
        private readonly tmdbService: TmdbService
    ) {}

    async syncMovies() {
        const [nowPlaying, upcoming] = await Promise.all([this.tmdbService.getList('now_playing'), this.tmdbService.getList('upcoming')]);

        await this.refreshSaved();

        for (const movie of mostPopular(nowPlaying, NOW_SHOWING)) {
            await this.add(movie.id, MovieStatus.NOW, null);
        }

        for (const movie of mostPopular(upcoming, COMING_SOON)) {
            await this.add(movie.id, MovieStatus.SOON, movie.release_date ? new Date(movie.release_date) : null);
        }

        await this.archiveGone(nowPlaying.map((movie) => movie.id));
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
            await this.moviesService.importFromTmdb(tmdbId, status, opensAt);
        } catch (error) {
            this.logger.warn(`Could not import TMDB movie ${tmdbId}: ${String(error)}`);
        }
    }

    private async archiveGone(nowPlayingIds: number[]) {
        await this.prismaService.movie.updateMany({
            where: {
                status: MovieStatus.NOW,
                tmdbId: { notIn: nowPlayingIds },
                screenings: {
                    none: {
                        status: ScreeningStatus.ACTIVE,
                        startsAt: { gt: new Date() },
                        seats: { some: { status: ScreeningSeatStatus.SOLD } },
                    },
                },
            },
            data: { status: MovieStatus.ARCHIVED },
        });
    }
}