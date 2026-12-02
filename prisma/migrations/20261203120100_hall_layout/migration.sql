-- AlterEnum
ALTER TYPE "seat_type" ADD VALUE 'PREMIUM';
ALTER TYPE "seat_type" ADD VALUE 'BLOCKED';

-- AlterTable
ALTER TABLE "halls"
    ADD COLUMN "rows" INTEGER,
    ADD COLUMN "cols" INTEGER,
    ADD COLUMN "aisles" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    ADD COLUMN "premium_rows" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    ADD COLUMN "sofa_count" INTEGER,
    ADD COLUMN "sofa_aisles" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    ADD COLUMN "formats" "screening_format"[] DEFAULT ARRAY['TWO_D']::"screening_format"[];

-- Layout of existing halls from their seats
UPDATE "halls" h SET
    "rows" = COALESCE((SELECT MAX(s."row") FROM "seats" s WHERE s."hall_id" = h."id"), 1),
    "cols" = h."columns",
    "sofa_count" = NULLIF((SELECT COUNT(*) FROM "seats" s WHERE s."hall_id" = h."id" AND s."type" = 'SOFA'), 0),
    "formats" = CASE WHEN h."type" = 'THREE_D' THEN ARRAY['TWO_D', 'THREE_D']::"screening_format"[] ELSE ARRAY['TWO_D']::"screening_format"[] END;

ALTER TABLE "halls"
    ALTER COLUMN "rows" SET NOT NULL,
    ALTER COLUMN "cols" SET NOT NULL;

ALTER TABLE "halls" DROP COLUMN "type", DROP COLUMN "columns";

-- DropEnum
DROP TYPE "hall_type";
