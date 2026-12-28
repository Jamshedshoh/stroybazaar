-- AlterTable
ALTER TABLE "AuthSettings" ADD COLUMN     "countries" TEXT[] DEFAULT ARRAY['tj']::TEXT[];

-- CreateTable
CREATE TABLE "SmsOtherCountriesChoice" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "provider" TEXT,
    "changedAt" TIMESTAMP(3) NOT NULL,
    "changedById" TEXT NOT NULL,

    CONSTRAINT "SmsOtherCountriesChoice_pkey" PRIMARY KEY ("id")
);

-- fill:begin
-- Nobody is locked out on the day this ships: Tajikistan plus the country of every existing account goes on.
-- The regexes follow packages/shared countries.ts (apps/auth-api/test/countries-migration.test.ts runs this block).
-- A missing row means the defaults, so one is written only when some account is from outside Tajikistan.
INSERT INTO "AuthSettings" ("id", "signUpCode", "signInCode", "updatedAt")
SELECT 1, true, false, CURRENT_TIMESTAMP
WHERE EXISTS (SELECT 1 FROM "User" WHERE "phone" NOT LIKE '+992%')
ON CONFLICT ("id") DO NOTHING;

UPDATE "AuthSettings" SET "countries" = ARRAY(
    SELECT DISTINCT found."id" FROM (
        SELECT 'tj' AS "id"
        UNION ALL
        SELECT CASE
            WHEN "phone" ~ '^\+992[0-9]{9}$' THEN 'tj'
            WHEN "phone" ~ '^\+998[0-9]{9}$' THEN 'uz'
            WHEN "phone" ~ '^\+996[0-9]{9}$' THEN 'kg'
            WHEN "phone" ~ '^\+7[67][0-9]{9}$' THEN 'kz'
            WHEN "phone" ~ '^\+7[3489][0-9]{9}$' THEN 'ru'
            WHEN "phone" ~ '^\+993[0-9]{8}$' THEN 'tm'
            WHEN "phone" ~ '^\+93[0-9]{9}$' THEN 'af'
            WHEN "phone" ~ '^\+86[0-9]{11}$' THEN 'cn'
            WHEN "phone" ~ '^\+90[0-9]{10}$' THEN 'tr'
            WHEN "phone" ~ '^\+971[0-9]{9}$' THEN 'ae'
            WHEN "phone" ~ '^\+1(204|226|236|249|250|257|263|289|306|343|354|365|367|368|382|403|416|418|428|431|437|438|450|468|474|506|514|519|548|579|581|584|587|604|613|639|647|672|683|705|709|742|753|778|780|782|807|819|825|867|873|879|902|905|942)[0-9]{7}$' THEN 'ca'
        END
        FROM "User"
    ) found
    WHERE found."id" IS NOT NULL
    ORDER BY 1
) WHERE "id" = 1;
-- fill:end
