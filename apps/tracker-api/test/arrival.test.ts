import { describe, expect, it } from "vitest";
import { arrivalOf } from "../src/arrival";

const at = (time: string) => new Date(`2027-01-05T${time}:00Z`);
const now = at("14:57");

describe("arrivalOf", () => {
  it("has nothing to say without a time", () => expect(arrivalOf(null, null, now)).toBeNull());
  it("rounds up to 5 minutes", () => {
    expect(arrivalOf(at("15:31"), "driver", now)).toEqual({ at: "2027-01-05T15:35:00.000Z", by: "driver", late: false });
    expect(arrivalOf(at("15:30"), "supplier", now)).toMatchObject({ at: "2027-01-05T15:30:00.000Z", by: "supplier" });
  });
  it("is late only when the time it shows has passed", () => {
    expect(arrivalOf(at("14:56"), "driver", now)).toMatchObject({ at: "2027-01-05T15:00:00.000Z", late: false });
    expect(arrivalOf(at("14:30"), "driver", now)).toMatchObject({ at: "2027-01-05T14:30:00.000Z", late: true });
  });
});
