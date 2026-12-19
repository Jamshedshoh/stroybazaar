import { prisma } from "@stroybazaar/db";
import { mediaStore, ObjectId } from "@stroybazaar/media-store";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { http, resetDatabase, seedMarketplace } from "./helpers";

let world: Awaited<ReturnType<typeof seedMarketplace>>;

beforeEach(async () => {
  await resetDatabase();
  world = await seedMarketplace();
  await (await mediaStore()).db.dropDatabase();
});

afterAll(async () => (await mediaStore()).close());

const caption = { en: "Cement bag", ru: "Мешок цемента", tj: "Халтаи семент" };

async function withImage(textStatus: "approved" | "pending") {
  const admin = await prisma.user.findFirstOrThrow({ where: { role: "admin" } });
  const _id = new ObjectId();
  const now = new Date();
  await (await mediaStore()).media.insertOne({
    _id,
    kind: "library",
    supplierId: null,
    categoryId: null,
    uploadedById: admin.id,
    mimeType: "image/png",
    byteSize: 10,
    caption,
    description: null,
    textStatus,
    moderatedById: null,
    moderatedAt: null,
    createdAt: now,
    updatedAt: now,
  });
  const id = _id.toHexString();
  await prisma.product.update({ where: { id: world.cement.id }, data: { mediaId: id, imageUrl: "https://example.com/old.jpg" } });
  return id;
}

describe("product images", () => {
  it("shows the chosen media image with its approved caption", async () => {
    const id = await withImage("approved");
    const res = await http().get(`/v1/products/${world.cement.id}`).expect(200);
    expect(res.body).toMatchObject({ image: `http://localhost:4003/files/${id}`, imageCaption: caption });
    const list = await http().get("/v1/products?city=khujand").expect(200);
    expect(list.body.find((p: { id: string }) => p.id === world.cement.id).image).toBe(`http://localhost:4003/files/${id}`);
  });

  it("hides a caption until a moderator approves it", async () => {
    await withImage("pending");
    const res = await http().get(`/v1/products/${world.cement.id}`).expect(200);
    expect(res.body.imageCaption).toBeNull();
  });

  it("falls back to the image link without a media image", async () => {
    await prisma.product.update({ where: { id: world.rebar.id }, data: { imageUrl: "https://example.com/rebar.jpg" } });
    const res = await http().get(`/v1/products/${world.rebar.id}`).expect(200);
    expect(res.body).toMatchObject({ image: "https://example.com/rebar.jpg", imageCaption: null });
  });
});
