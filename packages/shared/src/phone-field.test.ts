import { describe, expect, it } from "vitest";
import { phoneFromField, phoneRest } from "./phone-field";

describe("phone field (+992 shown, the rest typed)", () => {
  it("puts +992 before the digits typed", () => {
    expect(phoneFromField("92 555 01 01")).toBe("+992925550101");
    expect(phoneFromField("925550101")).toBe("+992925550101");
    expect(phoneFromField(" 92-555-01-01 ")).toBe("+992925550101");
  });

  it("keeps the +992 shown even when the digits are too few or too many, so the server can say so", () => {
    expect(phoneFromField("92 555 01")).toBe("+9929255501");
    expect(phoneFromField("")).toBe("+992");
  });

  it("takes a full number as it is: pasted, autofilled, or another country's", () => {
    expect(phoneFromField("+992 92 555 01 01")).toBe("+992925550101");
    expect(phoneFromField("992925550101")).toBe("+992925550101");
    expect(phoneFromField("+7 900 123 45 67")).toBe("+79001234567");
  });

  it("shows a full Tajik number without its +992", () => {
    expect(phoneRest("+992925550101")).toBe("925550101");
    expect(phoneRest("+992 92 555 01 01")).toBe("92 555 01 01");
    expect(phoneRest(" + 992-92 555")).toBe("92 555");
  });

  it("leaves everything else as typed", () => {
    expect(phoneRest("92 555")).toBe("92 555");
    expect(phoneRest("992")).toBe("992");
    expect(phoneRest("+998 90 123")).toBe("+998 90 123");
    expect(phoneRest("")).toBe("");
  });
});
