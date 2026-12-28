// What the help bot says, in the three languages people choose from. Plain text: no Markdown.
import type { Language } from "@stroybazaar/db";

type Texts = {
  whoAreYou: string;
  buyer: string;
  supplier: string;
  menu: string;
  noFaqs: string;
  writeToUs: string;
  back: string;
  toMenu: string;
  writePrompt: string;
  sharePhone: string;
  received: (n: number) => string;
  linked: string;
  noAccount: string;
  /** The number belongs to an account whose phone was never confirmed by SMS: not linked. */
  unconfirmed: string;
  notYourContact: string;
  badPhone: string;
  textOnly: string;
  tooLong: string;
  limit: string;
  gone: string;
};

const ru: Texts = {
  whoAreYou: "Вы покупаете или продаёте на StroyBazaar?",
  buyer: "Я покупатель",
  supplier: "Я поставщик",
  menu: "Вот ответы на частые вопросы. Не нашли свой? Напишите нам.",
  noFaqs: "Напишите нам свой вопрос — мы ответим здесь.",
  writeToUs: "✍️ Написать нам",
  back: "« Назад",
  toMenu: "☰ Меню",
  writePrompt:
    "Напишите вопрос одним сообщением и отправьте его. Мы ответим здесь.\n\nЧтобы мы видели ваш аккаунт и заказы, поделитесь номером телефона кнопкой ниже.",
  sharePhone: "📱 Поделиться номером",
  received: (n) => `Спасибо, мы получили ваше сообщение (обращение №${n}) и ответим здесь.`,
  linked: "Спасибо! Этот чат связан с вашим аккаунтом StroyBazaar.",
  noAccount: "Спасибо. На этот номер нет аккаунта StroyBazaar, поэтому ответим только здесь.",
  unconfirmed: "Спасибо. Этот номер ещё не подтверждён по SMS в StroyBazaar, поэтому мы не связали чат с аккаунтом. Ответим здесь.",
  notYourContact: "Пожалуйста, поделитесь своим номером кнопкой ниже.",
  badPhone: "Не удалось прочитать номер. Попробуйте ещё раз кнопкой ниже.",
  textOnly: "Пока я понимаю только текстовые сообщения.",
  tooLong: "Сообщение слишком длинное: не больше 4000 символов.",
  limit: "Сегодня вы открыли много обращений. Напишите в открытое обращение или попробуйте завтра.",
  gone: "Этого раздела больше нет.",
};

const tj: Texts = {
  whoAreYou: "Шумо дар StroyBazaar мехаред ё мефурӯшед?",
  buyer: "Ман харидорам",
  supplier: "Ман таъминкунандаам",
  menu: "Ин ҷо ҷавобҳо ба саволҳои маъмул. Саволи худро наёфтед? Ба мо нависед.",
  noFaqs: "Саволи худро ба мо нависед — мо ҳамин ҷо ҷавоб медиҳем.",
  writeToUs: "✍️ Ба мо нависед",
  back: "« Бозгашт",
  toMenu: "☰ Меню",
  writePrompt:
    "Саволи худро дар як паём нависед ва фиристед. Мо ҳамин ҷо ҷавоб медиҳем.\n\nБарои он ки мо аккаунт ва фармоишҳои шуморо бинем, рақами телефонро бо тугмаи поён фиристед.",
  sharePhone: "📱 Фиристодани рақам",
  received: (n) => `Ташаккур, паёми шумо гирифта шуд (дархости №${n}). Мо ҳамин ҷо ҷавоб медиҳем.`,
  linked: "Ташаккур! Ин чат ба аккаунти StroyBazaar-и шумо пайваст шуд.",
  noAccount: "Ташаккур. Бо ин рақам аккаунти StroyBazaar нест, бинобар ин танҳо ҳамин ҷо ҷавоб медиҳем.",
  unconfirmed: "Ташаккур. Ин рақам дар StroyBazaar ҳанӯз бо SMS тасдиқ нашудааст, бинобар ин чатро ба аккаунт напайвастем. Ҳамин ҷо ҷавоб медиҳем.",
  notYourContact: "Лутфан рақами худро бо тугмаи поён фиристед.",
  badPhone: "Рақамро хонда натавонистем. Бо тугмаи поён боз кӯшиш кунед.",
  textOnly: "Ҳоло ман танҳо паёмҳои матниро мефаҳмам.",
  tooLong: "Паём хеле дароз аст: на бештар аз 4000 аломат.",
  limit: "Имрӯз шумо дархостҳои зиёд кушодед. Дар дархости кушода нависед ё фардо кӯшиш кунед.",
  gone: "Ин бахш дигар нест.",
};

const en: Texts = {
  whoAreYou: "Are you buying or selling on StroyBazaar?",
  buyer: "I'm a buyer",
  supplier: "I'm a supplier",
  menu: "Here are answers to common questions. Can't find yours? Write to us.",
  noFaqs: "Write us your question and we'll answer here.",
  writeToUs: "✍️ Write to us",
  back: "« Back",
  toMenu: "☰ Menu",
  writePrompt:
    "Type your question in one message and send it. We'll answer here.\n\nTo let us see your account and orders, share your phone number with the button below.",
  sharePhone: "📱 Share my phone number",
  received: (n) => `Thanks, we got your message (request #${n}) and will answer here.`,
  linked: "Thanks! This chat is now linked to your StroyBazaar account.",
  noAccount: "Thanks. No StroyBazaar account uses this number, so we'll answer here only.",
  unconfirmed: "Thanks. This number hasn't been confirmed by SMS on StroyBazaar yet, so we haven't linked this chat to an account. We'll answer here.",
  notYourContact: "Please share your own number with the button below.",
  badPhone: "We couldn't read that number. Please try again with the button below.",
  textOnly: "For now I can only read text messages.",
  tooLong: "That message is too long: 4000 characters at most.",
  limit: "You've opened many requests today. Please write in your open request or try again tomorrow.",
  gone: "That section is no longer there.",
};

export const TEXTS = {
  /** Asked before a language is chosen, so in all three. */
  chooseLanguage: "Выберите язык · Забонро интихоб кунед · Choose a language",
  languages: [
    ["ru", "Русский"],
    ["tj", "Тоҷикӣ"],
    ["en", "English"],
  ] as [Language, string][],
  ru,
  tj,
  en,
};

export type BotTexts = Texts;
