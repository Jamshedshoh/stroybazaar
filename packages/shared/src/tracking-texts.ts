// Words for following a delivery, said the same in every app. Each app spreads `trackingTexts[locale]` into its dictionary.
import { fromTajikInput, tajikInput } from "./dates";
import type { Locale } from "./locales";

const en = {
  "track.title": "Following the delivery",
  "track.step.preparing": "Being prepared",
  "track.step.on_the_way": "On the way",
  "track.step.delivered": "Delivered",
  "track.pickedUpAt": "Left at {time}",
  "track.deliveredAt": "Delivered at {time}",
  "track.turn.next": "The driver is coming to you now.",
  "track.turn.other_first": "The driver has another delivery first.",
  "track.noTime": "The time isn't known yet.",
  "track.arrives": "Arrives about {time}",
  "track.late": "Running late: was expected about {time}",
  "track.callDriver": "Call the driver to ask.",
  "track.switch": "Let the buyer follow this delivery",
  "track.switchHint": "They see when it leaves, whose turn it is and about when it arrives.",
  "track.on": "The buyer can follow this delivery.",
  "track.turnOn": "Turn on",
  "track.turnOff": "Turn off",
  "track.every": "Let buyers follow every delivery",
  "track.everyHint": "You can still turn it on or off for one order.",
  "track.everySave": "Save",
  "track.supplierTurn.next": "The driver delivers this one next.",
  "track.supplierTurn.other_first": "The driver delivers another order first.",
  "track.time": "When does it arrive?",
  "track.timeChange": "Change the time",
  "track.timeSave": "Save the time",
  "track.timeClear": "Take the time back",
  "track.driverTime": "When will you be there?",
  "track.driverTimeHint": "The buyer sees this time. You can change it on the way.",
  "track.driverTimeOptional": "You can pick the order up without it.",
  "track.in.30": "in 30 min",
  "track.in.60": "in 1 hour",
  "track.in.120": "in 2 hours",
  "track.in.180": "in 3 hours",
  "track.in.none": "don't say",
  "track.in.other": "another time",
  "track.youArrive": "The buyer expects you about {time}",
  "track.isNext": "Next",
  "track.isNextHint": "You deliver this order next. Its buyer knows you are coming.",
  "track.makeNext": "Deliver this one next",
  "track.timeNotSaved": "The order is picked up, but the time wasn't saved.",
  "track.error.CANT_TRACK": "The buyer picks this order up, so there is no delivery to follow.",
  "track.error.ORDER_OVER": "This order has been delivered or cancelled.",
  "track.error.NOT_TRACKED": "The supplier has turned this off for the order.",
  "track.error.NOT_ON_THE_WAY": "Pick the order up first.",
  "track.error.BAD_TIME": "Choose a time from now on, within 14 days.",
  "track.truckHere": "The truck was here at {time}.",
  "track.seenAt": "The truck was seen at {time}.",
  "track.openMap": "Open in maps",
  "track.noMap": "The map can't be shown right now.",
  "track.mapCtrl": "Use Ctrl + scroll to zoom the map",
  "track.mapFingers": "Use two fingers to move the map",
  "track.mapIn": "Zoom in",
  "track.mapOut": "Zoom out",
  "track.truck": "The truck",
  "track.place": "Where to deliver",
  "track.mark": "Mark where to deliver",
  "track.markHint": "Press the exact place on the map. The driver sees it, and the arrival time gets more exact. The written address still counts.",
  "track.markSave": "Save the place",
  "track.markChange": "Move the mark",
  "track.markRemove": "Remove the mark",
  "track.markCancel": "Cancel",
  "track.markHere": "I'm there now",
  "track.markNoHere": "Your position couldn't be found. Mark the place on the map.",
  "track.error.BAD_PLACE": "Mark a place in Tajikistan.",
};
export type TrackingTexts = Record<keyof typeof en, string>;

const ru: TrackingTexts = {
  "track.title": "Ход доставки",
  "track.step.preparing": "Готовится",
  "track.step.on_the_way": "В пути",
  "track.step.delivered": "Доставлен",
  "track.pickedUpAt": "Выехал в {time}",
  "track.deliveredAt": "Доставлен в {time}",
  "track.turn.next": "Водитель едет к вам.",
  "track.turn.other_first": "Сначала водитель везёт другой заказ.",
  "track.noTime": "Время пока неизвестно.",
  "track.arrives": "Приедет примерно в {time}",
  "track.late": "Опаздывает: ждали примерно в {time}",
  "track.callDriver": "Позвоните водителю, чтобы уточнить.",
  "track.switch": "Показывать покупателю ход доставки",
  "track.switchHint": "Он видит, когда заказ выехал, чья очередь и когда примерно приедет.",
  "track.on": "Покупатель видит ход доставки.",
  "track.turnOn": "Включить",
  "track.turnOff": "Выключить",
  "track.every": "Показывать покупателям ход каждой доставки",
  "track.everyHint": "Для отдельного заказа это можно включить или выключить.",
  "track.everySave": "Сохранить",
  "track.supplierTurn.next": "Этот заказ водитель везёт следующим.",
  "track.supplierTurn.other_first": "Сначала водитель везёт другой заказ.",
  "track.time": "Когда приедет заказ?",
  "track.timeChange": "Изменить время",
  "track.timeSave": "Сохранить время",
  "track.timeClear": "Убрать время",
  "track.driverTime": "Когда вы будете на месте?",
  "track.driverTimeHint": "Это время увидит покупатель. В пути его можно изменить.",
  "track.driverTimeOptional": "Заказ можно забрать и без этого.",
  "track.in.30": "через 30 мин",
  "track.in.60": "через 1 час",
  "track.in.120": "через 2 часа",
  "track.in.180": "через 3 часа",
  "track.in.none": "не указывать",
  "track.in.other": "другое время",
  "track.youArrive": "Покупатель ждёт вас примерно в {time}",
  "track.isNext": "Следующий",
  "track.isNextHint": "Этот заказ вы везёте следующим. Покупатель знает, что вы едете.",
  "track.makeNext": "Везти этот следующим",
  "track.timeNotSaved": "Заказ забран, но время не сохранилось.",
  "track.error.CANT_TRACK": "Этот заказ покупатель забирает сам, доставки нет.",
  "track.error.ORDER_OVER": "Этот заказ уже доставлен или отменён.",
  "track.error.NOT_TRACKED": "Поставщик выключил это для заказа.",
  "track.error.NOT_ON_THE_WAY": "Сначала заберите заказ.",
  "track.error.BAD_TIME": "Выберите время не раньше текущего и не позже чем через 14 дней.",
  "track.truckHere": "Машина была здесь в {time}.",
  "track.seenAt": "Машину видели в {time}.",
  "track.openMap": "Открыть на карте",
  "track.noMap": "Карту сейчас не показать.",
  "track.mapCtrl": "Ctrl + прокрутка меняет масштаб карты",
  "track.mapFingers": "Двигайте карту двумя пальцами",
  "track.mapIn": "Приблизить",
  "track.mapOut": "Отдалить",
  "track.truck": "Машина",
  "track.place": "Куда доставить",
  "track.mark": "Отметить, куда доставить",
  "track.markHint": "Нажмите точное место на карте. Его увидит водитель, и время прибытия станет точнее. Написанный адрес остаётся в силе.",
  "track.markSave": "Сохранить место",
  "track.markChange": "Передвинуть отметку",
  "track.markRemove": "Убрать отметку",
  "track.markCancel": "Отмена",
  "track.markHere": "Я сейчас там",
  "track.markNoHere": "Не удалось определить, где вы. Отметьте место на карте.",
  "track.error.BAD_PLACE": "Отметьте место в Таджикистане.",
};

const tj: TrackingTexts = {
  "track.title": "Рафти расонидан",
  "track.step.preparing": "Омода мешавад",
  "track.step.on_the_way": "Дар роҳ",
  "track.step.delivered": "Расонида шуд",
  "track.pickedUpAt": "Соати {time} ба роҳ баромад",
  "track.deliveredAt": "Соати {time} расонида шуд",
  "track.turn.next": "Ронанда ҳоло назди шумо меояд.",
  "track.turn.other_first": "Ронанда аввал фармоиши дигарро мерасонад.",
  "track.noTime": "Вақташ ҳанӯз маълум нест.",
  "track.arrives": "Тахминан соати {time} мерасад",
  "track.late": "Дер мекунад: тахминан соати {time} интизор будем",
  "track.callDriver": "Ба ронанда занг зада пурсед.",
  "track.switch": "Ба харидор рафти расониданро нишон додан",
  "track.switchHint": "Ӯ мебинад, ки фармоиш кай баромад, навбати кист ва тахминан кай мерасад.",
  "track.on": "Харидор рафти расониданро мебинад.",
  "track.turnOn": "Фаъол кардан",
  "track.turnOff": "Хомӯш кардан",
  "track.every": "Ба харидорон рафти ҳар расониданро нишон додан",
  "track.everyHint": "Барои як фармоиш онро алоҳида фаъол ё хомӯш кардан мумкин аст.",
  "track.everySave": "Нигоҳ доштан",
  "track.supplierTurn.next": "Ронанда баъди ин маҳз ҳамин фармоишро мерасонад.",
  "track.supplierTurn.other_first": "Ронанда аввал фармоиши дигарро мерасонад.",
  "track.time": "Фармоиш кай мерасад?",
  "track.timeChange": "Иваз кардани вақт",
  "track.timeSave": "Нигоҳ доштани вақт",
  "track.timeClear": "Гирифтани вақт",
  "track.driverTime": "Шумо кай мерасед?",
  "track.driverTimeHint": "Ин вақтро харидор мебинад. Дар роҳ онро иваз кардан мумкин аст.",
  "track.driverTimeOptional": "Фармоишро бе ин ҳам гирифтан мумкин аст.",
  "track.in.30": "баъди 30 дақиқа",
  "track.in.60": "баъди 1 соат",
  "track.in.120": "баъди 2 соат",
  "track.in.180": "баъди 3 соат",
  "track.in.none": "нагуфтан",
  "track.in.other": "вақти дигар",
  "track.youArrive": "Харидор шуморо тахминан соати {time} интизор аст",
  "track.isNext": "Навбатӣ",
  "track.isNextHint": "Ин фармоишро навбатӣ мерасонед. Харидор медонад, ки шумо меоед.",
  "track.makeNext": "Инро навбатӣ мерасонам",
  "track.timeNotSaved": "Фармоиш гирифта шуд, вале вақт нигоҳ дошта нашуд.",
  "track.error.CANT_TRACK": "Ин фармоишро харидор худаш мегирад, расонидан нест.",
  "track.error.ORDER_OVER": "Ин фармоиш аллакай расонида ё бекор карда шудааст.",
  "track.error.NOT_TRACKED": "Таъминкунанда инро барои фармоиш хомӯш кардааст.",
  "track.error.NOT_ON_THE_WAY": "Аввал фармоишро гиред.",
  "track.error.BAD_TIME": "Вақтеро интихоб кунед, ки нагузашта бошад ва аз 14 рӯз дер набошад.",
  "track.truckHere": "Мошин соати {time} дар ин ҷо буд.",
  "track.seenAt": "Мошинро соати {time} диданд.",
  "track.openMap": "Дар харита кушодан",
  "track.noMap": "Харитаро ҳоло нишон додан намешавад.",
  "track.mapCtrl": "Ctrl + чархондани чархак миқёси харитаро иваз мекунад",
  "track.mapFingers": "Харитаро бо ду ангушт ҳаракат диҳед",
  "track.mapIn": "Наздик кардан",
  "track.mapOut": "Дур кардан",
  "track.truck": "Мошин",
  "track.place": "Ба куҷо расондан",
  "track.mark": "Нишон диҳед, ки ба куҷо расонанд",
  "track.markHint": "Ҷойи аниқро дар харита пахш кунед. Онро ронанда мебинад ва вақти расидан аниқтар мешавад. Суроғаи навишташуда дар эътибор мемонад.",
  "track.markSave": "Нигоҳ доштани ҷой",
  "track.markChange": "Ивази нишона",
  "track.markRemove": "Гирифтани нишона",
  "track.markCancel": "Бекор кардан",
  "track.markHere": "Ман ҳоло он ҷо ҳастам",
  "track.markNoHere": "Ҷойи шумо муайян нашуд. Ҷойро дар харита нишон диҳед.",
  "track.error.BAD_PLACE": "Ҷойро дар Тоҷикистон нишон диҳед.",
};

export const trackingTexts: Record<Locale, TrackingTexts> = { en, ru, tj };

const MONTHS: Record<Locale, string[]> = {
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
  ru: ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"],
  tj: ["январ", "феврал", "март", "апрел", "май", "июн", "июл", "август", "сентябр", "октябр", "ноябр", "декабр"],
};

/** A moment as people in Tajikistan say it: "15:40" today, "Jan 6, 15:40" on another day. Phones lack Tajik dates, so the names are here. */
export function tajikClock(moment: string | Date, locale: Locale, now: Date = new Date()): string {
  const [day = "", time = ""] = tajikInput(moment).split("T");
  if (day === tajikInput(now).slice(0, 10)) return time;
  const month = MONTHS[locale][Number(day.slice(5, 7)) - 1];
  const date = Number(day.slice(8));
  return `${locale === "en" ? `${month} ${date}` : `${date} ${month}`}, ${time}`;
}

/** "Arrives about 15:40", or that it is late. */
export function arrivalText(arrival: { at: string; late: boolean }, locale: Locale, now: Date = new Date()): string {
  return trackingTexts[locale][arrival.late ? "track.late" : "track.arrives"].replace("{time}", tajikClock(arrival.at, locale, now));
}

/** What a refusal from tracker-api means, in the person's language; null for a code that isn't about tracking. */
export function trackingErrorText(code: string, locale: Locale): string | null {
  const key = `track.error.${code}`;
  return Object.hasOwn(en, key) ? trackingTexts[locale][key as keyof TrackingTexts] : null;
}

/** The quick answers to "when?", in minutes, then saying nothing and naming a time. */
export const ARRIVAL_CHOICES = ["30", "60", "120", "180", "other"] as const;

/** The moment an arrival form names: a quick answer counts from now, "other" is a time in Tajikistan. Null: nothing said. */
export function readArrival(choice: string, other: string, now: Date = new Date()): { at: string | null } | { error: "BAD_TIME" } {
  if (choice === "" || choice === "none") return { at: null };
  const at = choice === "other" ? fromTajikInput(other) : (ARRIVAL_CHOICES as readonly string[]).includes(choice) ? new Date(now.getTime() + Number(choice) * 60_000).toISOString() : null;
  return at === null || Date.parse(at) < now.getTime() - 60_000 ? { error: "BAD_TIME" } : { at };
}
