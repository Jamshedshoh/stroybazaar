import { prisma } from "@stroybazaar/db";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app";
import { monthStart } from "../src/limits";
import { asked, claudeWill, message, reset, say, says, start, staff, stop, supplier, type Staff } from "./helpers";

let admin: Staff;
let farida: Staff;

const spend = (supplierId: string, costUsd: number, createdAt = new Date()) =>
  prisma.assistantUsage.create({
    data: { supplierId, userId: "u", model: "m", inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, costUsd, createdAt },
  });

const PERSON = { userDailyTokens: 100_000, userFreeze: true };

beforeAll(start);
afterAll(stop);
beforeEach(async () => {
  await reset();
  vi.spyOn(console, "info").mockImplementation(() => {});
  admin = await staff("+992900000009", [], { role: "admin" });
  farida = await staff("+992900000001", [await supplier("Yard")]);
});

describe("the assistant's settings", () => {
  it("are for admins only", async () => {
    expect((await farida.get("/admin/settings")).status).toBe(403);
    expect((await farida.put("/admin/settings", { enabled: true, model: "claude-haiku-5-5", dailyUsd: 1000, monthlyUsd: 1000, ...PERSON })).status).toBe(403);
    expect(await prisma.assistantSettings.count()).toBe(0);
  });

  it("start with the defaults, and say who changed them", async () => {
    expect((await admin.get("/admin/settings")).body).toEqual({
      enabled: true, model: "claude-haiku-5-5", dailyUsd: 1, monthlyUsd: 50, ...PERSON, setUp: true, monthUsd: 0, suppliersWithPass: 0, topSuppliers: [], updatedAt: null, updatedBy: null,
    });
    const saved = await admin.put("/admin/settings", { enabled: true, model: "claude-haiku-5-5", dailyUsd: 2.5, monthlyUsd: 80, ...PERSON });
    expect(saved.status).toBe(200);
    expect(saved.body).toMatchObject({ dailyUsd: 2.5, monthlyUsd: 80, updatedAt: expect.any(String), updatedBy: { id: admin.user.id, phone: "+992900000009" } });
    expect((await admin.get("/admin/settings")).body).toEqual(saved.body);
  });

  it("refuse amounts outside 0 to 1000", async () => {
    for (const wrong of [{ dailyUsd: -1 }, { monthlyUsd: 1001 }, { dailyUsd: "1" }, { userDailyTokens: 0 }, { userDailyTokens: 1.5 }]) {
      expect((await admin.put("/admin/settings", { enabled: true, model: "claude-haiku-5-5", dailyUsd: 1, monthlyUsd: 50, ...PERSON, ...wrong })).status).toBe(422);
    }
  });

  it("a saved limit applies to the next message", async () => {
    const { id } = (await farida.post("/conversations")).body;
    claudeWill(says("Салом!"));
    await say(farida, id, "Привет");
    await admin.put("/admin/settings", { enabled: true, model: "claude-haiku-5-5", dailyUsd: 0.001, monthlyUsd: 50, ...PERSON });
    const refused = await farida.post(`/conversations/${id}/messages`, message("Ещё"));
    expect(refused.body).toMatchObject({ code: "ASSISTANT_UNAVAILABLE", details: { reason: "daily_limit" } });
    expect(asked).toHaveLength(1);
  });

  it("a chosen model answers the next message, in a chat that is already going too", async () => {
    const { id } = (await farida.post("/conversations")).body;
    claudeWill(says("Салом!"));
    await say(farida, id, "Привет");
    for (const model of ["claude-sonnet-5-6", "claude-opus-5-6"]) {
      const saved = await admin.put("/admin/settings", { enabled: true, model, dailyUsd: 1, monthlyUsd: 50, ...PERSON });
      expect([saved.status, saved.body.model]).toEqual([200, model]);
      claudeWill(says("ok"));
      expect((await say(farida, id, "Ещё")).failure).toBeNull();
    }
    expect(asked.map((params) => params.model)).toEqual(["claude-haiku-5-5", "claude-sonnet-5-6", "claude-opus-5-6"]);
    // Only Haiku has no stand-in for a declined request.
    expect(asked.map((params) => "fallbacks" in params)).toEqual([false, true, true]);
  });

  it("refuse a model that isn't on the list", async () => {
    const settings = { enabled: true, dailyUsd: 1, monthlyUsd: 50, ...PERSON };
    for (const model of ["claude-next", "", undefined]) expect((await admin.put("/admin/settings", { ...settings, model })).status).toBe(422);
  });

  it("switching off stops new messages", async () => {
    const { id } = (await farida.post("/conversations")).body;
    await admin.put("/admin/settings", { enabled: false, model: "claude-haiku-5-5", dailyUsd: 1, monthlyUsd: 50, ...PERSON });
    expect((await farida.get("/assistant")).body).toEqual({ available: false, reason: "off" });
    expect((await farida.post(`/conversations/${id}/messages`, message("Привет"))).body.details).toEqual({ reason: "off" });
  });

  it("say when there is no API key", async () => {
    const answer = await request(createApp({ ask: null })).get("/v1/admin/settings").set("Authorization", `Bearer ${admin.token}`);
    expect(answer.body.setUp).toBe(false);
  });

  it("add up this month in Tajikistan, and name who spent the most", async () => {
    const yards = await Promise.all(Array.from({ length: 11 }, (_, i) => supplier(`Yard ${i + 1}`)));
    for (const [i, yard] of yards.entries()) await spend(yard.id, (i + 1) / 100);
    await spend(yards[0]!.id, 0.5, monthStart());
    await spend(yards[1]!.id, 7, new Date(monthStart().getTime() - 1));
    await spend("deleted", 0.2);
    const { monthUsd, topSuppliers } = (await admin.get("/admin/settings")).body;
    expect(monthUsd).toBeCloseTo(1.36, 6);
    expect(topSuppliers).toHaveLength(10);
    expect(topSuppliers.slice(0, 3)).toEqual([
      { id: yards[0]!.id, name: "Yard 1", monthUsd: 0.51 },
      { id: "deleted", name: null, monthUsd: 0.2 },
      { id: yards[10]!.id, name: "Yard 11", monthUsd: 0.11 },
    ]);
  });
});
