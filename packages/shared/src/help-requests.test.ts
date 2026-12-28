import { describe, expect, it } from "vitest";
import {
  HELP_DAILY_NEW_LIMIT,
  HELP_REQUEST_SOURCES,
  HELP_REQUEST_STATUSES,
  HELP_TEXT_MAX,
  HELP_TOPICS,
  maskPhone,
  normalizeTelegramPhone,
  requestListStamp,
  requestStamp,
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

  const base = { status: "open", assignee: null, messages: [{ id: "m1", deliveryError: null }] };

  it("a request's stamp changes with its messages, status, assignee and delivery errors", () => {
    const stamp = requestStamp(base);
    expect(stamp).toMatch(/^[0-9a-f]{8}$/);
    expect(requestStamp({ ...base })).toBe(stamp);
    expect(requestStamp({ ...base, messages: [...base.messages, { id: "m2" }] })).not.toBe(stamp);
    expect(requestStamp({ ...base, status: "waiting" })).not.toBe(stamp);
    expect(requestStamp({ ...base, assignee: { id: "a1" } })).not.toBe(stamp);
    expect(requestStamp({ ...base, messages: [{ id: "m1", deliveryError: "Forbidden" }] })).not.toBe(stamp);
  });

  it("a request's stamp ignores what changes just because it was read", () => {
    expect(requestStamp({ ...base, unread: true, lastMessageAt: "2026-12-28T10:00:00Z" } as typeof base)).toBe(requestStamp(base));
  });

  it("a list's stamp changes with a request's status, last message, unread mark, assignee and the counts", () => {
    const item = { id: "r1", status: "open", lastMessageAt: "2026-12-28T10:00:00Z", unread: false };
    const stamp = requestListStamp([item]);
    expect(requestListStamp([{ ...item }])).toBe(stamp);
    expect(requestListStamp([{ ...item, lastMessageAt: "2026-12-28T10:01:00Z" }])).not.toBe(stamp);
    expect(requestListStamp([{ ...item, unread: true }])).not.toBe(stamp);
    expect(requestListStamp([{ ...item, status: "closed" }])).not.toBe(stamp);
    expect(requestListStamp([{ ...item, assignee: { id: "a1" } }])).not.toBe(stamp);
    expect(requestListStamp([item, { ...item, id: "r2" }])).not.toBe(stamp);
    expect(requestListStamp([item], { new: 1 })).not.toBe(requestListStamp([item], { new: 2 }));
  });
});
