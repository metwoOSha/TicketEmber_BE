export interface TmdbMovie {
    id: number;
    title: string;
    overview: string;
    runtime: number | null;
    poster_path: string | null;
    release_date: string;
    genres: { id: number; name: string }[];
    vote_average: number;
    original_language: string;
    /** Present when asked with append_to_response=videos */
    videos?: { results: { key: string; site: string; type: string; official: boolean }[] };
    /** Present when asked with append_to_response=release_dates */
    release_dates?: { results: { iso_3166_1: string; release_dates: { certification: string }[] }[] };
}

export interface TmdbSearchMovie {
    id: number;
    title: string;
    release_date: string;
    popularity: number;
}

export interface TmdbSearchResponse {
    results: TmdbSearchMovie[];
}

export interface TmdbCredits {
    crew: { job: string; name: string }[];
}
