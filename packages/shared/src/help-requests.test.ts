import { describe, expect, it } from "vitest";
import {
  HELP_DAILY_NEW_LIMIT,
  HELP_REQUEST_SOURCES,
  HELP_REQUEST_STATUSES,
  HELP_TEXT_MAX,
  HELP_TOPICS,
  maskPhone,
  normalizeTelegramPhone,
  statusAfterPersonMessage,
} from "./help-requests";

describe("help requests", () => {
  it("masks all but the country code and the last four digits", () => {
    expect(maskPhone("+992925550101")).toBe("+992 ••• 0101");
  });

  it("normalises the phone Telegram shares, with or without the plus", () => {
    expect(normalizeTelegramPhone("992925550101")).toBe("+992925550101");
    expect(normalizeTelegramPhone("+992 92 555-01-01")).toBe("+992925550101");
    expect(normalizeTelegramPhone("12")).toBeNull();
    expect(normalizeTelegramPhone("not a phone")).toBeNull();
  });

  it("reopens a waiting or closed request when the person writes", () => {
    expect(statusAfterPersonMessage("waiting")).toBe("open");
    expect(statusAfterPersonMessage("closed")).toBe("open");
    expect(statusAfterPersonMessage("new")).toBe("new");
    expect(statusAfterPersonMessage("open")).toBe("open");
  });

  it("has the topics, statuses, sources and limits the spec names", () => {
    expect(HELP_TOPICS).toEqual(["order", "account", "products", "other"]);
    expect(HELP_REQUEST_STATUSES).toEqual(["new", "open", "waiting", "closed"]);
    expect(HELP_REQUEST_SOURCES).toEqual(["telegram", "website", "app"]);
    expect([HELP_TEXT_MAX, HELP_DAILY_NEW_LIMIT]).toEqual([4000, 10]);
  });
});
