import { describe, expect, it } from "vitest";
import { maskCodes } from "../src/mask";

describe("maskCodes", () => {
  it("hides every run of four or more digits", () => {
    expect(maskCodes("StroyBazaar code: 123456")).toBe("StroyBazaar code: ••••");
    expect(maskCodes("Your StroyBazaar code is 123456. It expires in 5 minutes.")).toBe("Your StroyBazaar code is ••••. It expires in 5 minutes.");
    expect(maskCodes("Order 12 of 3")).toBe("Order 12 of 3");
  });
});
