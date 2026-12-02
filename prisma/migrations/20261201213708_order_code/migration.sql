/*
  Warnings:

  - A unique constraint covering the columns `[code]` on the table `orders` will be added. If there are existing duplicate values, this will fail.
  - Added the required column `code` to the `orders` table without a default value. This is not possible if the table is not empty.

*/
-- 1. Add the column as nullable: existing orders get NULL for now
ALTER TABLE "orders" ADD COLUMN "code" VARCHAR(8);

-- 2. Give every existing order its own code
UPDATE "orders" SET "code" = upper(substr(gen_random_uuid()::text, 1, 8));

-- 3. Now every row has a code, so the column can be required
ALTER TABLE "orders" ALTER COLUMN "code" SET NOT NULL;

-- 4. Unique index: fast lookup by code and no duplicates
CREATE UNIQUE INDEX "orders_code_key" ON "orders"("code");
