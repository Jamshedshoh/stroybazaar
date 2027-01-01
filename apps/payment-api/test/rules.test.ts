import { prisma, Prisma } from "@stroybazaar/db";
import { addPass, bookPaid, endPass, lockPayments, lockSpot, premiumAccess, refundPayment, releaseUnpaid, startTrial } from "@stroybazaar/server";
import { beforeEach, describe, expect, it } from "vitest";
import { booking, DAY, inDays, payment, premiumOn, resetDatabase, spot, supplier } from "./helpers";

beforeEach(resetDatabase);

const access = (id: string) => premiumAccess(id, "assistant");
const give = (supplierId: string, days: number) =>
  prisma.$transaction(async (tx) => {
    await lockPayments(tx, supplierId);
    return addPass(tx, { supplierId, feature: "assistant", source: "gift", days });
  });

describe("a premium feature", () => {
  it("is open while premium is off, and when only that feature is off", async () => {
    const { id } = await supplier();
    expect(await access(id)).toMatchObject({ state: "open" });
    await premiumOn();
    await prisma.premiumPrice.update({ where: { feature: "assistant" }, data: { on: false } });
    expect(await access(id)).toMatchObject({ state: "open" });
  });

  it("remembers a pass while premium is off", async () => {
    const { id } = await supplier();
    await give(id, 30);
    expect(await access(id)).toMatchObject({ state: "open", hasPass: true });
  });

  it("offers a trial once, and a trial can't start twice at the same moment", async () => {
    const { id } = await supplier();
    await premiumOn();
    expect(await access(id)).toMatchObject({ state: "trial_ready", endsAt: null });
    await Promise.all([startTrial(id, "assistant"), startTrial(id, "assistant")]);
    expect(await prisma.premiumPass.count()).toBe(1);
    expect(await access(id)).toMatchObject({ state: "trial", hasPass: false });

    await prisma.premiumPass.updateMany({ data: { startsAt: inDays(-31), endsAt: inDays(-1) } });
    expect(await access(id)).toMatchObject({ state: "none" });
    await startTrial(id, "assistant");
    expect(await prisma.premiumPass.count()).toBe(1);
  });

  it("offers no trial when admins set no days for it", async () => {
    const { id } = await supplier();
    await premiumOn({ trialDays: 0 });
    expect(await access(id)).toMatchObject({ state: "none" });
  });

  it("adds a pass to the end of the trial", async () => {
    const { id } = await supplier();
    await premiumOn();
    await startTrial(id, "assistant");
    const trial = await prisma.premiumPass.findFirstOrThrow();
    const pass = await give(id, 30);
    expect(pass.startsAt).toEqual(trial.endsAt);
    expect(await access(id)).toMatchObject({ state: "trial", hasPass: true, endsAt: new Date(trial.endsAt.getTime() + 30 * DAY) });
  });

  it("moves later passes earlier when one ends early", async () => {
    const { id } = await supplier();
    await premiumOn();
    const first = await give(id, 30);
    await give(id, 30);
    await prisma.$transaction((tx) => endPass(tx, first.id));
    const { state, endsAt } = await access(id);
    expect(state).toBe("pass");
    expect(Math.abs(endsAt!.getTime() - inDays(30).getTime())).toBeLessThan(5000);
  });
});

describe("an ad's booking", () => {
  const late = { payBy: new Date(Date.now() - 1000) };
  const release = (spotId: string) =>
    prisma.$transaction(async (tx) => {
      await lockSpot(tx, spotId);
      return releaseUnpaid(tx, spotId);
    });
  const paid = (id: string) => prisma.$transaction((tx) => bookPaid(tx, id));

  it("loses its places when it isn't paid in time, and only then", async () => {
    const [{ id }, other, s] = [await supplier(), await supplier("Other"), await spot(2)];
    const overdue = await booking(s.id, id, late);
    const waiting = await booking(s.id, other.id);
    expect(await release(s.id)).toBe(1);
    expect(await prisma.booking.findUniqueOrThrow({ where: { id: overdue.id } })).toMatchObject({ status: "unpaid" });
    expect((await prisma.spotPlace.findMany()).map((p) => p.bookingId)).toEqual([waiting.id, waiting.id, waiting.id]);
  });

  it("is booked by a late payment while its places are free", async () => {
    const [{ id }, s] = [await supplier(), await spot()];
    const b = await booking(s.id, id, late);
    await release(s.id);
    expect(await paid(b.id)).toBe("booked");
    expect(await prisma.spotPlace.count({ where: { bookingId: b.id } })).toBe(3);
  });

  it("is refunded when another supplier has the place, it was cancelled, or it has begun", async () => {
    const [{ id }, other, s] = [await supplier(), await supplier("Other"), await spot()];
    const b = await booking(s.id, id, late);
    await release(s.id);
    await booking(s.id, other.id, { status: "booked" });
    expect(await paid(b.id)).toBe("place_gone");
    expect(await prisma.booking.findUniqueOrThrow({ where: { id: b.id } })).toMatchObject({ status: "unpaid" });

    const cancelled = await booking((await spot()).id, id, { status: "cancelled" });
    expect(await paid(cancelled.id)).toBe("cancelled");
    const begun = await booking((await spot()).id, id, { status: "unpaid", startsOn: inDays(-1) });
    expect(await paid(begun.id)).toBe("place_gone");
    const booked = await booking((await spot()).id, id, { status: "booked" });
    expect(await paid(booked.id)).toBe("twice");
  });
});

describe("a refund", () => {
  const refund = async (data: Parameters<typeof payment>[1], amount: number) => {
    const p = await payment((await supplier()).id, { status: "paid", ...data });
    await prisma.$transaction((tx) => refundPayment(tx, p, { amount: new Prisma.Decimal(amount), reason: "test" }));
    return prisma.payment.findUniqueOrThrow({ where: { id: p.id }, include: { events: true } });
  };

  it("goes through Alif in full, and by hand for a part or a Visa card", async () => {
    expect(await refund({}, 200)).toMatchObject({ status: "refund_due", refundByHand: false, events: [{ kind: "refund_due", note: "200.00 test" }] });
    expect(await refund({}, 50)).toMatchObject({ status: "refund_due", refundByHand: true, nextCheckAt: null });
    expect(await refund({ method: "visa" }, 200)).toMatchObject({ refundByHand: true });
  });
});
