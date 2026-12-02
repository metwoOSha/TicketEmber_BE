-- CreateEnum
CREATE TYPE "movie_status" AS ENUM ('NOW', 'SOON', 'ARCHIVED');

-- AlterTable: tmdb_id is optional for movies added by hand
ALTER TABLE "movies" ALTER COLUMN "tmdb_id" DROP NOT NULL;
ALTER TABLE "movies"
    ADD COLUMN "status" "movie_status" NOT NULL DEFAULT 'NOW',
    ADD COLUMN "opens_at" TIMESTAMP(3),
    ADD COLUMN "age_rating" VARCHAR(8),
    ADD COLUMN "trailer_key" TEXT,
    ADD COLUMN "original_language" VARCHAR(8) NOT NULL DEFAULT 'en',
    ADD COLUMN "tint" TEXT[] DEFAULT ARRAY[]::TEXT[],
    ADD COLUMN "last_synced_at" TIMESTAMP(3);

-- A tint from the palette for existing movies (same palette as src/common/utils/tint.ts)
UPDATE "movies" m SET "tint" = ARRAY[p."palette"[m."id" % 8 + 1][1], p."palette"[m."id" % 8 + 1][2]]
FROM (SELECT ARRAY[
    ['#1F7A52', '#0A2A1C'],
    ['#3F63D6', '#101A3E'],
    ['#D79A33', '#35220A'],
    ['#C0406A', '#2E0E1C'],
    ['#5B8DEF', '#14264D'],
    ['#E08A2E', '#4A2208'],
    ['#2BB3A3', '#0E3B3A'],
    ['#8B7BFF', '#17143A']
] AS "palette") p;

-- CreateIndex
CREATE INDEX "movies_status_idx" ON "movies"("status");
