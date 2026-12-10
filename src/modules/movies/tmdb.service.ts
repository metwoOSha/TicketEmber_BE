import { BadGatewayException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { TmdbCredits, TmdbMovie, TmdbSearchMovie, TmdbSearchResponse } from './tmdb.types.js';

const TMDB_BASE_URL = 'https://api.themoviedb.org/3';

/** Countries whose age certification we prefer, in order */
const CERTIFICATION_COUNTRIES = ['UA', 'US', 'GB'];

@Injectable()
export class TmdbService {
    private readonly token: string;

    constructor(private readonly configService: ConfigService) {
        this.token = this.configService.getOrThrow<string>('TMDB_ACCESS_TOKEN');
    }

    async getMovie(tmdbId: number): Promise<TmdbMovie> {
        return await this.request<TmdbMovie>(`/movie/${tmdbId}`, { append_to_response: 'videos,release_dates' }, `Movie ${tmdbId}`);
    }

    async searchMovies(query: string): Promise<TmdbSearchMovie[]> {
        const response = await this.request<TmdbSearchResponse>('/search/movie', { query, include_adult: 'false' }, 'Search');
        return response.results;
    }

    async getList(list: 'now_playing' | 'upcoming'): Promise<TmdbSearchMovie[]> {
        const response = await this.request<TmdbSearchResponse>(`/movie/${list}`, { region: 'US' }, `List ${list}`);
        return response.results;
    }

    async getDirector(tmdbId: number): Promise<string | null> {
        const credits = await this.request<TmdbCredits>(`/movie/${tmdbId}/credits`, {}, `Movie ${tmdbId}`);
        return credits.crew.find((member) => member.job === 'Director')?.name ?? null;
    }

    /** YouTube key of the official trailer */
    trailerKey(movie: TmdbMovie): string | null {
        const trailers = (movie.videos?.results ?? []).filter((video) => video.site === 'YouTube' && video.type === 'Trailer');
        return (trailers.find((video) => video.official) ?? trailers[0])?.key ?? null;
    }

    /** "16+" style rating from the first country that has one */
    ageRating(movie: TmdbMovie): string | null {
        const countries = movie.release_dates?.results ?? [];

        for (const code of CERTIFICATION_COUNTRIES) {
            const certification = countries
                .find((country) => country.iso_3166_1 === code)
                ?.release_dates.map((release) => release.certification)
                .find(Boolean);

            if (certification) return certification.slice(0, 8);
        }

        return null;
    }

    private async request<T>(path: string, params: Record<string, string>, subject: string): Promise<T> {
        const url = new URL(`${TMDB_BASE_URL}${path}`);
        for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);

        const response = await fetch(url, {
            headers: {
                Authorization: `Bearer ${this.token}`,
                accept: 'application/json',
            },
        });

        if (response.status === 404) {
            throw new NotFoundException(`${subject} not found in TMDB`);
        }

        if (!response.ok) {
            throw new BadGatewayException(`TMDB responded with status ${response.status}`);
        }

        return (await response.json()) as T;
    }
}
