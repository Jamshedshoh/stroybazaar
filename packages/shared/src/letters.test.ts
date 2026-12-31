import { describe, expect, it } from "vitest";
import { byLetter, compareNames, letterOf, letterRow, readLetter } from "./letters";

const labels = (locale: "en" | "ru" | "tj") => letterRow(locale).map((l) => l.label).join("|");

describe("letterRow", () => {
  it("follows each language's alphabet and ends with digits", () => {
    expect(labels("en")).toBe("A|B|C|D|E|F|G|H|I|J|K|L|M|N|O|P|Q|R|S|T|U|V|W|X|Y|Z|0–9");
    expect(labels("ru")).toBe("А|Б|В|Г|Д|Е|Ё|Ж|З|И|Й|К|Л|М|Н|О|П|Р|С|Т|У|Ф|Х|Ц|Ч|Ш|Щ|Э|Ю|Я|0–9");
    expect(labels("tj")).toBe("А|Б|В|Г Ғ|Д|Е|Ё|Ж|З|И Ӣ Й|К Қ|Л|М|Н|О|П|Р|С|Т|У|Ӯ|Ф|Х Ҳ|Ч Ҷ|Ш|Э|Ю|Я|0–9");
  });
});

describe("letterOf", () => {
  it.each([
    ["Кнауф", "к"], ["Knauf", "к"], ["Sheetrock", "ш"], ["Shchit", "щ"], ["Ceresit", "ц"], ["Caparol", "к"],
    ["Hilti", "х"], ["Jotun", "ж"], ["Yutong", "ю"], ["Weber", "в"], ["Қубур", "к"], ["Ҷ", "ч"], ["Ӯ", "у"],
  ])("Russian: %s under %s", (name, letter) => expect(letterOf(name, "ru")).toBe(letter));

  it.each([
    ["Ғишт", "г"], ["Гипс", "г"], ["Ghisht", "г"], ["Ҳалқа", "х"], ["Hilti", "х"], ["Хишт", "х"], ["Ҷ", "ч"], ["Jotun", "ч"],
    ["Чӯб", "ч"], ["Изолятсия", "и"], ["Ӣ", "и"], ["Йод", "и"], ["Қубур", "к"], ["Кабел", "к"], ["Quvur", "к"], ["Цемент", "с"], ["Щит", "ш"], ["Ceresit", "с"],
  ])("Tajik: %s under %s", (name, letter) => expect(letterOf(name, "tj")).toBe(letter));

  it.each([
    ["cement", "c"], ["Кабель", "k"], ["Шпаклёвка", "s"], ["Ҷ", "j"], ["Ҳ", "h"], ["Émail", "e"],
  ])("English: %s under %s", (name, letter) => expect(letterOf(name, "en")).toBe(letter));

  it("skips leading punctuation, reads decomposed characters and groups digits", () => {
    expect(letterOf(" «Кнауф»", "ru")).toBe("к");
    expect(letterOf("Йод".normalize("NFD"), "ru")).toBe("й");
    expect(letterOf("3D панель", "ru")).toBe("0");
  });

  it("gives no letter to a name it can't read", () => {
    expect(letterOf("水泥", "ru")).toBeNull();
    expect(letterOf("", "en")).toBeNull();
  });

  it("only ever answers with a letter in that language's row", () => {
    const starts = [..."abcdefghijklmnopqrstuvwxyzабвгғдеёжзиӣйкқлмнопрстуӯфхҳцчҷшщыэюя0123456789"];
    for (const locale of ["en", "ru", "tj"] as const) {
      const keys = letterRow(locale).map((l) => l.key);
      for (const start of starts) expect(keys, `${locale} ${start}`).toContain(letterOf(start, locale));
    }
  });
});

describe("readLetter", () => {
  it("takes any letter of a joined button and ignores what the row doesn't have", () => {
    expect(readLetter("Ғ", "tj")).toBe("г");
    expect(readLetter("Қ", "tj")).toBe("к");
    expect(readLetter("к", "ru")).toBe("к");
    expect(readLetter("к", "en")).toBeUndefined();
    expect(readLetter("nonsense", "en")).toBeUndefined();
    expect(readLetter(undefined, "en")).toBeUndefined();
  });
});

describe("byLetter", () => {
  it("keeps the names under the letter, in alphabetical order", () => {
    const names = ["Ғишт", "Цемент", "Гипс", "Газоблок"];
    expect(byLetter(names, (n) => n, "г", "tj")).toEqual(["Газоблок", "Гипс", "Ғишт"]);
    expect(byLetter(names, (n) => n, undefined, "tj")).toEqual(names);
  });

  it("orders Tajik letters by the alphabet", () => {
    expect(["Лак", "Қубур", "Кабел"].sort(compareNames)).toEqual(["Кабел", "Қубур", "Лак"]);
  });
});
