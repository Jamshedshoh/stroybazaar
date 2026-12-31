-- Read-only check, before deploying migration 20261228150000_sign_in_countries: the accounts whose phone number fits
-- no country of packages/shared countries.ts (a country not in the table, or the wrong length, such as a Tajik number
-- without 9 digits). After the deploy they couldn't sign in. No rows: nobody is locked out. Run it as deploy/README.md
-- says. The CASE is the migration's (apps/auth-api/test/countries-migration.test.ts keeps the two the same).
SELECT "id", "phone", "role", "createdAt"
FROM "User"
WHERE (CASE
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
    END) IS NULL
ORDER BY "createdAt";
