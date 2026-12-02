-- CreateEnum
CREATE TYPE "check_in_result" AS ENUM ('VALID', 'USED', 'WRONG_SHOWTIME', 'UNPAID', 'NOT_FOUND', 'CHECKED_IN');

-- CreateTable
CREATE TABLE "check_in_scans" (
    "id" SERIAL NOT NULL,
    "ticket_code" TEXT NOT NULL,
    "screening_id" INTEGER,
    "result" "check_in_result" NOT NULL,
    "actor_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "check_in_scans_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "check_in_scans_created_at_idx" ON "check_in_scans"("created_at");

-- AddForeignKey
ALTER TABLE "check_in_scans" ADD CONSTRAINT "check_in_scans_screening_id_fkey" FOREIGN KEY ("screening_id") REFERENCES "screenings"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "check_in_scans" ADD CONSTRAINT "check_in_scans_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
