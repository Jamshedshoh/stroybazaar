-- AlterTable
ALTER TABLE "StaffMembership" ADD COLUMN     "isMaster" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "name" TEXT;

-- Until now a person's name was the one admins gave them here.
UPDATE "StaffMembership" SET "name" = "User"."name" FROM "User" WHERE "User"."id" = "StaffMembership"."userId";

-- The only staff member of a supplier is its master. Where there are more, an admin chooses.
UPDATE "StaffMembership" SET "isMaster" = true
WHERE "supplierId" IN (SELECT "supplierId" FROM "StaffMembership" GROUP BY "supplierId" HAVING COUNT(*) = 1);

-- The suppliers' Help answer, unless an admin has changed it.
UPDATE "FaqEntry" SET "answer" = '{"en": "Open Staff in the menu of the supplier website, or Settings → Staff in the app, and add your colleague''s name and phone number. Only a master sees it. Your colleague then signs in with that number on the supplier website or app, and chooses a password the first time. If your company has no master yet, message StroyBazaar.", "ru": "Откройте «Сотрудники» в меню сайта для поставщиков или «Настройки → Сотрудники» в приложении и добавьте имя и номер телефона коллеги. Этот раздел видит только главный сотрудник. Коллега сможет войти с этим номером на сайте или в приложении для поставщиков и при первом входе задать пароль. Если в вашей компании ещё нет главного сотрудника, напишите в StroyBazaar.", "tj": "Дар менюи сомонаи таъминкунандагон «Кормандон» ё дар барнома «Танзимот → Кормандон»-ро кушоед ва ном ва рақами телефони ҳамкорро илова кунед. Ин бахшро танҳо корманди асосӣ мебинад. Баъд ҳамкор бо ҳамин рақам ба сомона ё барномаи таъминкунандагон ворид шуда, бори аввал парол мегузорад. Агар ширкати шумо ҳанӯз корманди асосӣ надошта бошад, ба StroyBazaar нависед."}'::jsonb
WHERE "id" = 'faq-s-staff' AND "answer" = '{"en": "StroyBazaar adds staff. Message the support account with your colleague''s phone number. Your colleague then signs in with that number on the supplier website or app, and chooses a password the first time.", "ru": "Сотрудников добавляет StroyBazaar. Напишите в поддержку номер телефона коллеги. Коллега сможет войти с этим номером на сайте или в приложении для поставщиков и при первом входе задать пароль.", "tj": "Кормандонро StroyBazaar илова мекунад. Рақами телефони ҳамкоратонро ба дастгирӣ нависед. Баъд ҳамкор бо ҳамин рақам ба сомона ё барномаи таъминкунандагон ворид шуда, бори аввал парол мегузорад."}'::jsonb;
