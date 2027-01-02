import { afterEach, describe, expect, it, vi } from "vitest";
import { createTranslator } from "./i18n";

const plain = (text: string) => text.replace(/\s/g, " ");

describe("Tajik amounts", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("are written the same where the browser has no Tajik formats, as in Chrome", () => {
    const { NumberFormat } = Intl;
    const withTajik = createTranslator({}, "tj");
    const server = [withTajik.money(1500.5), withTajik.number(1500.5), withTajik.money(780)];
    vi.stubGlobal("Intl", {
      ...Object.fromEntries(Object.getOwnPropertyNames(Intl).map((name) => [name, Intl[name as keyof typeof Intl]])),
      NumberFormat: function (tag: string, options?: Intl.NumberFormatOptions) {
        return new NumberFormat(tag.startsWith("tg") ? "en-US" : tag, options);
      },
    });
    const withoutTajik = createTranslator({}, "tj");
    expect([withoutTajik.money(1500.5), withoutTajik.number(1500.5), withoutTajik.money(780)]).toEqual(server);
    expect(server.map(plain)).toEqual(["1 500,50 сом.", "1 500,5", "780,00 сом."]);
  });
});
