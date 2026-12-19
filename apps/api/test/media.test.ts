import { prisma } from "@stroybazaar/db";
import { beforeEach, describe, expect, it } from "vitest";
import { http, resetDatabase, seedMarketplace } from "./helpers";

let world: Awaited<ReturnType<typeof seedMarketplace>>;

beforeEach(async () => {
  await resetDatabase();
  world = await seedMarketplace();
});

const caption = { en: "Cement bag", ru: "Мешок цемента", tj: "Халтаи семент" };

async function withImage(textStatus: "approved" | "pending") {
  const admin = await prisma.user.findFirstOrThrow({ where: { role: "admin" } });
  const media = await prisma.mediaAsset.create({
    data: {
      kind: "library",
      storageKey: "library/00000000-0000-0000-0000-000000000001.png",
      mimeType: "image/png",
      byteSize: 10,
      uploadedById: admin.id,
      caption,
      textStatus,
    },
  });
  await prisma.product.update({ where: { id: world.cement.id }, data: { mediaId: media.id, imageUrl: "https://example.com/old.jpg" } });
  return media;
}

describe("product images", () => {
  it("shows the chosen media image with its approved caption", async () => {
    const media = await withImage("approved");
    const res = await http().get(`/v1/products/${world.cement.id}`).expect(200);
    expect(res.body).toMatchObject({ image: `http://localhost:4003/files/${media.storageKey}`, imageCaption: caption });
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
