-- CreateEnum
CREATE TYPE "screening_format" AS ENUM ('TWO_D', 'THREE_D', 'IMAX');

-- CreateEnum
CREATE TYPE "screening_status" AS ENUM ('ACTIVE', 'CANCELLED');

-- AlterTable
ALTER TABLE "screenings" RENAME COLUMN "sofa_price" TO "premium_price";
ALTER TABLE "screenings"
    ADD COLUMN "format" "screening_format" NOT NULL DEFAULT 'TWO_D',
    ADD COLUMN "language" TEXT NOT NULL DEFAULT 'Original',
    ADD COLUMN "status" "screening_status" NOT NULL DEFAULT 'ACTIVE';

-- Screenings in a 3D hall were 3D
UPDATE "screenings" s SET "format" = 'THREE_D' FROM "halls" h WHERE h."id" = s."hall_id" AND h."type" = 'THREE_D';
