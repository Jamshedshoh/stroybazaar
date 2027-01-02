// The privacy policy. A DRAFT written from what the system really keeps: the owner, and best a lawyer, must approve it.
// Once approved, set APPROVED to the day it was; until then the page says that it is a draft.
import type { Locale } from "@stroybazaar/shared";

export const APPROVED: string | null = null;

type Policy = { draft: string; intro: string; sections: { title: string; points: string[] }[]; deleteTitle: string; deleteSteps: string[]; deleteNote: string };

export const PRIVACY: Record<Locale, Policy> = {
  en: {
    draft: "This is a draft. It hasn't been approved yet.",
    intro: "What StroyBazaar knows about you, why, and who sees it. It covers the websites, the StroyBazaar apps for buyers, suppliers and drivers, and the help desk in Telegram.",
    sections: [
      {
        title: "What we keep",
        points: [
          "Your phone number, your name if you give it, your language, and your password in a form nobody can read.",
          "Your orders: what you ordered, the delivery address, the place you marked on the map, prices and reviews.",
          "Your quote requests, and what you write to us or to the assistant for suppliers.",
          "For a supplier's driver: the name, phone number, vehicle and number plate the supplier entered, and the orders they delivered.",
        ],
      },
      {
        title: "Where a driver is",
        points: [
          "Only the drivers' app sends it, only after the driver agrees, and only while they deliver an order its buyer follows. A notification on the phone shows it all that time.",
          "Only the buyer of the order the driver delivers next and its supplier see it.",
          "We keep the last place only, no trail. It is deleted when the order is delivered, when the driver stops sharing, and at the latest half an hour after the last one came.",
        ],
      },
      {
        title: "Who sees your data",
        points: [
          "A supplier sees the orders made from them, with the buyer's name, phone and address. The driver sees them for the orders they deliver; the address is hidden a day after delivery.",
          "Companies that work for us get only what they need: Twilio or OsonSMS your phone number, to send a code; Telegram your messages, if you write to us there; Anthropic what a supplier writes or sends to the assistant.",
          "The map comes from OpenFreeMap. Your browser asks it for the part of the map you look at, so it sees your internet address, but not who you are or your order.",
          "We don't sell your data and don't show other companies' advertising trackers.",
        ],
      },
      {
        title: "How long, and your choices",
        points: [
          "We keep your data while you have an account. You can ask us what we keep, correct it, or have your account deleted.",
          "After that, orders stay with the supplier without your name and phone number, because suppliers must account for what they sold.",
        ],
      },
    ],
    deleteTitle: "Delete my account",
    deleteSteps: ["In the drivers' app: Profile, then Delete my account.", "Anywhere else: sign in on this website and write to us that you want your account deleted."],
    deleteNote: "We remove your name, phone number, password and addresses within 30 days. Orders stay with the supplier without them.",
  },
  ru: {
    draft: "Это черновик. Он ещё не утверждён.",
    intro: "Что StroyBazaar знает о вас, зачем и кто это видит. Касается сайтов, приложений StroyBazaar для покупателей, поставщиков и водителей и поддержки в Telegram.",
    sections: [
      {
        title: "Что мы храним",
        points: [
          "Ваш номер телефона, имя, если вы его указали, язык и пароль в виде, который никто не может прочитать.",
          "Ваши заказы: что вы заказали, адрес доставки, место, отмеченное на карте, цены и отзывы.",
          "Ваши запросы цен и то, что вы пишете нам или помощнику для поставщиков.",
          "О водителе поставщика: имя, телефон, машину и её номер, которые указал поставщик, и доставленные заказы.",
        ],
      },
      {
        title: "Где находится водитель",
        points: [
          "Это отправляет только приложение для водителей, только с согласия водителя и только пока он везёт заказ, за которым следит покупатель. Всё это время на телефоне видно уведомление.",
          "Это видят только покупатель заказа, который водитель везёт следующим, и его поставщик.",
          "Мы храним только последнее место, без маршрута. Оно удаляется, когда заказ доставлен, когда водитель перестал его показывать, и не позже чем через полчаса после последнего сообщения.",
        ],
      },
      {
        title: "Кто видит ваши данные",
        points: [
          "Поставщик видит заказы, сделанные у него, с именем, телефоном и адресом покупателя. Водитель видит их для заказов, которые везёт; адрес скрывается через день после доставки.",
          "Компании, которые работают для нас, получают только нужное: Twilio или OsonSMS — номер телефона, чтобы отправить код; Telegram — ваши сообщения, если вы пишете нам там; Anthropic — то, что поставщик пишет или отправляет помощнику.",
          "Карту даёт OpenFreeMap. Ваш браузер запрашивает у него нужную часть карты, поэтому он видит ваш интернет-адрес, но не знает, кто вы и что заказали.",
          "Мы не продаём ваши данные и не используем рекламные трекеры других компаний.",
        ],
      },
      {
        title: "Как долго и что вы можете",
        points: [
          "Мы храним данные, пока у вас есть аккаунт. Вы можете узнать, что мы храним, исправить это или удалить аккаунт.",
          "После этого заказы остаются у поставщика без вашего имени и телефона: поставщик должен вести учёт проданного.",
        ],
      },
    ],
    deleteTitle: "Удалить мой аккаунт",
    deleteSteps: ["В приложении для водителей: Профиль, затем «Удалить мой аккаунт».", "Во всех остальных случаях: войдите на этот сайт и напишите нам, что хотите удалить аккаунт."],
    deleteNote: "Мы удалим ваше имя, телефон, пароль и адреса в течение 30 дней. Заказы останутся у поставщика без них.",
  },
  tj: {
    draft: "Ин лоиҳа аст. Он ҳанӯз тасдиқ нашудааст.",
    intro: "StroyBazaar дар бораи шумо чӣ медонад, барои чӣ ва инро кӣ мебинад. Ин ба сомонаҳо, барномаҳои StroyBazaar барои харидорон, таъминкунандагон ва ронандагон ва кӯмак дар Telegram дахл дорад.",
    sections: [
      {
        title: "Мо чиро нигоҳ медорем",
        points: [
          "Рақами телефон, ном, агар гуфта бошед, забон ва рамзи шумо дар шакле, ки касе хонда наметавонад.",
          "Фармоишҳои шумо: чӣ фармудед, суроғаи расондан, ҷойе, ки дар харита нишон додед, нархҳо ва шарҳҳо.",
          "Дархостҳои нархи шумо ва он чи ба мо ё ба ёрдамчии таъминкунандагон менависед.",
          "Дар бораи ронандаи таъминкунанда: ном, телефон, мошин ва рақами он, ки таъминкунанда навиштааст, ва фармоишҳои расонидааш.",
        ],
      },
      {
        title: "Ронанда дар куҷост",
        points: [
          "Инро танҳо барномаи ронандагон мефиристад, танҳо бо розигии ронанда ва танҳо вақте ки ӯ фармоиши зери назари харидорро мебарад. Дар ин муддат дар телефон огоҳинома намоён аст.",
          "Инро танҳо харидори фармоише, ки ронанда навбатӣ мерасонад, ва таъминкунандаи он мебинанд.",
          "Мо танҳо ҷойи охиринро нигоҳ медорем, на роҳи гузаштаро. Он ҳангоми расонидани фармоиш, ҳангоми қатъ кардани ронанда ва дертаринаш ним соат пас аз хабари охирин нест мешавад.",
        ],
      },
      {
        title: "Маълумоти шуморо кӣ мебинад",
        points: [
          "Таъминкунанда фармоишҳоеро, ки аз ӯ кардаанд, бо ном, телефон ва суроғаи харидор мебинад. Ронанда инро барои фармоишҳои мебурдааш мебинад; суроға як рӯз пас аз расондан пинҳон мешавад.",
          "Ширкатҳое, ки барои мо кор мекунанд, танҳо чизи лозимаро мегиранд: Twilio ё OsonSMS рақами телефонро барои фиристодани рамз; Telegram паёмҳои шуморо, агар он ҷо ба мо нависед; Anthropic он чиро, ки таъминкунанда ба ёрдамчӣ менависад ё мефиристад.",
          "Харитаро OpenFreeMap медиҳад. Браузери шумо қисми лозимаи харитаро аз он мепурсад, бинобар ин он суроғаи интернетии шуморо мебинад, аммо намедонад, ки шумо кистед ва чӣ фармудед.",
          "Мо маълумоти шуморо намефурӯшем ва пайгирҳои таблиғотии ширкатҳои дигарро истифода намебарем.",
        ],
      },
      {
        title: "То кай ва шумо чӣ карда метавонед",
        points: [
          "Мо маълумотро то вақте нигоҳ медорем, ки ҳисоб доред. Шумо метавонед пурсед, ки чиро нигоҳ медорем, онро ислоҳ кунед ё ҳисобро нест кунонед.",
          "Баъд аз ин фармоишҳо бе ном ва телефони шумо дар таъминкунанда мемонанд, зеро ӯ бояд ҳисоби фурӯхтаашро барад.",
        ],
      },
    ],
    deleteTitle: "Ҳисоби маро нест кунед",
    deleteSteps: ["Дар барномаи ронандагон: Профил, баъд «Ҳисоби маро нест кунед».", "Дар ҳолатҳои дигар: ба ин сомона дароед ва ба мо нависед, ки мехоҳед ҳисобатон нест карда шавад."],
    deleteNote: "Мо ном, телефон, рамз ва суроғаҳои шуморо дар давоми 30 рӯз нест мекунем. Фармоишҳо бе онҳо дар таъминкунанда мемонанд.",
  },
};
