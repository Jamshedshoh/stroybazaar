// Words for a supplier's staff and its masters, said the same on the supplier website and in its phone app.
import type { Locale } from "./locales";

const en = {
  "staff.title": "Staff",
  "staff.hint": "The people who work for you here. They can do everything except manage staff: that is for masters.",
  "staff.master": "Master",
  "staff.you": "you",
  "staff.unconfirmed": "Someone registered this number without confirming it by a code. Make sure the account is really your colleague's.",
  "staff.add": "Add a colleague",
  "staff.addHint": "They sign in with this number and choose a password the first time, after a code by SMS.",
  "staff.name": "Name",
  "staff.phone": "Phone number",
  "staff.change": "Change",
  "staff.makeMaster": "Make a master",
  "staff.makeMasterHint": "A master can add and remove staff, and other masters too.",
  "staff.unmakeMaster": "No longer a master",
  "staff.remove": "Remove from staff",
  "staff.removeHint": "They lose access at once. Their own account stays.",
  "staff.onlyMaster": "You are the only master. Make someone else a master before you step down or leave.",
  "staff.notMaster": "Only a master of your company can manage staff.",
  "staff.error.NOT_MASTER": "Only a master of your company can manage staff.",
  "staff.error.LAST_MASTER": "Make someone else a master first: your company always needs one.",
  "staff.error.ALREADY_STAFF": "This person is already on your staff.",
  "staff.error.COUNTRY_NOT_ALLOWED": "Numbers of this country can't sign in, or the number isn't complete.",
  "staff.error.NOT_FOUND": "This person is no longer on your staff.",
  "staff.error.VALIDATION_ERROR": "Check the name and the phone number.",
};

export type StaffTexts = typeof en;

const ru: StaffTexts = {
  "staff.title": "Сотрудники",
  "staff.hint": "Люди, которые работают у вас здесь. Они могут всё, кроме управления сотрудниками: это делают главные.",
  "staff.master": "Главный",
  "staff.you": "вы",
  "staff.unconfirmed": "Этот номер зарегистрировали, не подтвердив его кодом. Убедитесь, что аккаунт действительно принадлежит вашему коллеге.",
  "staff.add": "Добавить сотрудника",
  "staff.addHint": "Сотрудник входит с этим номером и при первом входе задаёт пароль после кода из SMS.",
  "staff.name": "Имя",
  "staff.phone": "Номер телефона",
  "staff.change": "Изменить",
  "staff.makeMaster": "Сделать главным",
  "staff.makeMasterHint": "Главный может добавлять и удалять сотрудников, в том числе других главных.",
  "staff.unmakeMaster": "Больше не главный",
  "staff.remove": "Удалить из сотрудников",
  "staff.removeHint": "Доступ пропадёт сразу. Личный аккаунт останется.",
  "staff.onlyMaster": "Вы единственный главный. Прежде чем уйти или снять с себя эту роль, сделайте главным кого-то ещё.",
  "staff.notMaster": "Управлять сотрудниками может только главный в вашей компании.",
  "staff.error.NOT_MASTER": "Управлять сотрудниками может только главный в вашей компании.",
  "staff.error.LAST_MASTER": "Сначала сделайте главным кого-то ещё: в компании всегда должен быть главный.",
  "staff.error.ALREADY_STAFF": "Этот человек уже есть среди ваших сотрудников.",
  "staff.error.COUNTRY_NOT_ALLOWED": "С номерами этой страны войти нельзя, или номер неполный.",
  "staff.error.NOT_FOUND": "Этого человека уже нет среди ваших сотрудников.",
  "staff.error.VALIDATION_ERROR": "Проверьте имя и номер телефона.",
};

const tj: StaffTexts = {
  "staff.title": "Кормандон",
  "staff.hint": "Одамоне, ки дар ин ҷо барои шумо кор мекунанд. Онҳо ҳама корро карда метавонанд, ғайр аз идораи кормандон: инро кормандони асосӣ мекунанд.",
  "staff.master": "Асосӣ",
  "staff.you": "шумо",
  "staff.unconfirmed": "Ин рақамро бе тасдиқ бо рамз сабт кардаанд. Боварӣ ҳосил кунед, ки ҳисоб воқеан аз они ҳамкори шумост.",
  "staff.add": "Илова кардани корманд",
  "staff.addHint": "Корманд бо ин рақам ворид мешавад ва бори аввал пас аз рамзи SMS парол мегузорад.",
  "staff.name": "Ном",
  "staff.phone": "Рақами телефон",
  "staff.change": "Тағйир додан",
  "staff.makeMaster": "Асосӣ кардан",
  "staff.makeMasterHint": "Корманди асосӣ метавонад кормандонро, аз ҷумла кормандони асосии дигарро, илова ва нест кунад.",
  "staff.unmakeMaster": "Дигар асосӣ не",
  "staff.remove": "Аз кормандон нест кардан",
  "staff.removeHint": "Дастрасӣ дарҳол қатъ мешавад. Ҳисоби шахсӣ мемонад.",
  "staff.onlyMaster": "Шумо ягона корманди асосӣ ҳастед. Пеш аз рафтан ё даст кашидан аз ин нақш каси дигарро асосӣ кунед.",
  "staff.notMaster": "Кормандонро танҳо корманди асосии ширкати шумо идора карда метавонад.",
  "staff.error.NOT_MASTER": "Кормандонро танҳо корманди асосии ширкати шумо идора карда метавонад.",
  "staff.error.LAST_MASTER": "Аввал каси дигарро асосӣ кунед: ширкат ҳамеша бояд корманди асосӣ дошта бошад.",
  "staff.error.ALREADY_STAFF": "Ин шахс аллакай дар байни кормандони шумост.",
  "staff.error.COUNTRY_NOT_ALLOWED": "Бо рақамҳои ин кишвар ворид шудан мумкин нест ё рақам пурра нест.",
  "staff.error.NOT_FOUND": "Ин шахс дигар дар байни кормандони шумо нест.",
  "staff.error.VALIDATION_ERROR": "Ном ва рақами телефонро санҷед.",
};

export const staffTexts: Record<Locale, StaffTexts> = { en, ru, tj };

/** What a refusal about staff means, in the person's language; null for a code that isn't about staff. */
export function staffErrorText(code: string, locale: Locale): string | null {
  const key = `staff.error.${code}`;
  return Object.hasOwn(en, key) ? staffTexts[locale][key as keyof StaffTexts] : null;
}
