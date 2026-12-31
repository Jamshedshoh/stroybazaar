import { describe, expect, it } from "vitest";
import { toCsv } from "./csv";

describe("toCsv", () => {
  it("quotes commas, quotes and line breaks, and starts with the mark Excel needs for Cyrillic", () => {
    expect(toCsv([["Имя", "a,b"], ['say "hi"', "one\ntwo"], [null, 12.5]])).toBe('\uFEFFИмя,"a,b"\r\n"say ""hi""","one\ntwo"\r\n,12.5\r\n');
  });

  it("keeps a spreadsheet from running what a person wrote", () => {
    expect(toCsv([["=1+1", "+992900", "-5", "@x", "\t=1", -5]])).toBe("\uFEFF'=1+1,'+992900,'-5,'@x,'\t=1,-5\r\n");
  });
});
