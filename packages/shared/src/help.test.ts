import { describe, expect, it } from "vitest";
import { paragraphs, TELEGRAM_LINK } from "./help";

describe("paragraphs", () => {
  it("splits an answer on blank lines, typed on any system", () => {
    expect(paragraphs("One\n\nTwo\r\n\r\nThree")).toEqual(["One", "Two", "Three"]);
  });

  it("keeps single line breaks inside a paragraph", () => {
    expect(paragraphs("Line one\nline two")).toEqual(["Line one\nline two"]);
  });

  it("has nothing to show for blank text", () => {
    expect(paragraphs("  \n\n ")).toEqual([]);
  });
});

describe("TELEGRAM_LINK", () => {
  it("accepts Telegram's own links: usernames and invite links", () => {
    for (const link of ["https://t.me/stroybazaar", "https://t.me/+AbC-12_x", "https://t.me/joinchat/AbC"]) {
      expect(TELEGRAM_LINK.test(link), link).toBe(true);
    }
  });

  it("refuses anything else", () => {
    for (const link of ["http://t.me/x", "https://telegram.org/x", "https://t.me/", "https://t.me/x?start=1"]) {
      expect(TELEGRAM_LINK.test(link), link).toBe(false);
    }
  });
});
