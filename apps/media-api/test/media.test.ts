import SwaggerParser from "@apidevtools/swagger-parser";
import { prisma } from "@stroybazaar/db";
import { mediaStore } from "@stroybazaar/media-store";
import { signAccessToken } from "@stroybazaar/server";
import type { OpenAPI } from "openapi-types";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";

const app = createApp();
const http = () => request(app);
const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
const as = (id: string) => ({ "X-Supplier-Id": id });
const t = (en: string) => ({ en, ru: en, tj: en });

// Smallest byte sequences each format is recognised by.
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 1, 2, 3]);
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0]);
const WEBP = Buffer.concat([Buffer.from("RIFF"), Buffer.from([0, 0, 0, 0]), Buffer.from("WEBPVP8 ")]);

let tokens: { admin: string; staffA: string; staffB: string; buyer: string; both: string };
let supplierA: string;
let supplierB: string;

beforeEach(async () => {
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = current_schema() AND tablename <> '_prisma_migrations'`;
  await prisma.$executeRawUnsafe(`TRUNCATE ${tables.map((x) => `"${x.tablename}"`).join(", ")} CASCADE`);
  await (await mediaStore()).db.dropDatabase();

  await prisma.catalogNode.createMany({
    data: [
      { id: "building", level: "department", name: t("Building"), ancestorIds: [] },
      { id: "cement", level: "category", parentId: "building", name: t("Cement"), ancestorIds: ["building"] },
      { id: "tiles", level: "category", parentId: "building", name: t("Tiles"), ancestorIds: ["building"] },
    ],
  });
  const supplier = { location: t("Khujand"), phones: [], languages: ["ru" as const], status: "verified" as const };
  supplierA = (await prisma.supplier.create({ data: { ...supplier, name: "Cement Yard" } })).id;
  supplierB = (await prisma.supplier.create({ data: { ...supplier, name: "Tile House" } })).id;

  const admin = await prisma.user.create({ data: { phone: "+992900000009", role: "admin" } });
  const staffA = await prisma.user.create({ data: { phone: "+992900000001", memberships: { create: { supplierId: supplierA } } } });
  const staffB = await prisma.user.create({ data: { phone: "+992900000002", memberships: { create: { supplierId: supplierB } } } });
  const buyer = await prisma.user.create({ data: { phone: "+992925550101" } });
  const both = await prisma.user.create({
    data: { phone: "+992900000004", memberships: { create: [{ supplierId: supplierA }, { supplierId: supplierB }] } },
  });
  const token = async (id: string) => (await signAccessToken(id)).token;
  tokens = {
    admin: await token(admin.id),
    staffA: await token(staffA.id),
    staffB: await token(staffB.id),
    buyer: await token(buyer.id),
    both: await token(both.id),
  };
});

afterAll(async () => (await mediaStore()).close());

function addToLibrary(fields: Record<string, string> = {}, file = PNG, name = "cement.png") {
  const req = http().post("/v1/library").set(bearer(tokens.admin));
  for (const [key, value] of Object.entries(fields)) req.field(key, value);
  return req.attach("file", file, name);
}

function upload(token: string, fields: Record<string, string> = {}, file = JPEG, name = "photo.jpg") {
  const req = http().post("/v1/uploads").set(bearer(token));
  for (const [key, value] of Object.entries(fields)) req.field(key, value);
  return req.attach("file", file, name);
}

const filePath = (url: string) => new URL(url).pathname;

describe("media-api", () => {
  it("serves a valid OpenAPI document", async () => {
    const res = await http().get("/openapi.json").expect(200);
    await expect(SwaggerParser.validate(structuredClone(res.body) as OpenAPI.Document)).resolves.toBeTruthy();
    expect(Object.keys(res.body.paths)).toEqual(
      expect.arrayContaining(["/library", "/uploads", "/uploads/{mediaId}", "/media/{mediaId}", "/moderation"]),
    );
  });

  describe("library", () => {
    it("is kept by moderators and browsed by every supplier", async () => {
      const added = await addToLibrary({ caption: "Cement bag, 50 kg", categoryId: "cement" }).expect(201);
      expect(added.body).toMatchObject({
        kind: "library",
        categoryId: "cement",
        mimeType: "image/png",
        byteSize: PNG.length,
        caption: t("Cement bag, 50 kg"),
        description: null,
        textStatus: "approved",
        supplierId: null,
      });
      expect(added.body.url).toBe(`http://localhost:4003/files/${added.body.id}`);

      for (const token of [tokens.staffA, tokens.staffB, tokens.admin]) {
        const list = await http().get("/v1/library").set(bearer(token)).expect(200);
        expect(list.body).toMatchObject({ total: 1, items: [{ id: added.body.id }] });
      }
    });

    it("takes a catalog node at any level as its suggested category", async () => {
      await prisma.catalogNode.createMany({
        data: [
          { id: "home", level: "department", name: t("Home"), ancestorIds: [] },
          { id: "floors", level: "category", parentId: "home", name: t("Floors"), ancestorIds: ["home"] },
        ],
      });
      const added = await addToLibrary({ categoryId: "floors" }).expect(201);
      expect(added.body.categoryId).toBe("floors");
      await http().patch(`/v1/media/${added.body.id}`).set(bearer(tokens.admin)).send({ categoryId: "home" }).expect(200);
      const refused = await addToLibrary({ categoryId: "nowhere" }).expect(422);
      expect(refused.body.code).toBe("UNKNOWN_CATEGORY");
    });

    it("is closed to buyers, and only moderators add to it", async () => {
      const buyer = await http().get("/v1/library").set(bearer(tokens.buyer)).expect(403);
      expect(buyer.body.code).toBe("NO_SUPPLIER");
      await http().post("/v1/library").set(bearer(tokens.staffA)).attach("file", PNG, "x.png").expect(403);
      await http().get("/v1/library").expect(401);
    });

    it("filters by category and searches captions in every language", async () => {
      await addToLibrary({ caption: "Cement bag", categoryId: "cement" }).expect(201);
      const tile = await addToLibrary({ caption: "Floor tile", categoryId: "tiles" }, WEBP, "tile.webp").expect(201);
      await http()
        .patch(`/v1/media/${tile.body.id}`)
        .set(bearer(tokens.admin))
        .send({ caption: { en: "Floor tile", ru: "Плитка напольная", tj: "Сафоли фарш" } })
        .expect(200);

      const byCategory = await http().get("/v1/library?categoryId=tiles").set(bearer(tokens.staffA)).expect(200);
      expect(byCategory.body.items.map((m: { id: string }) => m.id)).toEqual([tile.body.id]);
      const search = await http().get(`/v1/library?search=${encodeURIComponent("плитка")}`).set(bearer(tokens.staffA)).expect(200);
      expect(search.body.items.map((m: { id: string }) => m.id)).toEqual([tile.body.id]);
    });
  });

  describe("files", () => {
    it("serves the stored image to anyone, with its type", async () => {
      const added = await addToLibrary().expect(201);
      const res = await http().get(filePath(added.body.url)).buffer(true).expect(200);
      expect(res.headers["content-type"]).toBe("image/png");
      expect(res.headers["cross-origin-resource-policy"]).toBe("cross-origin");
      expect(Buffer.from(res.body).equals(PNG)).toBe(true);
    });

    it("refuses files that are not images, too large or missing", async () => {
      const text = await upload(tokens.staffA, {}, Buffer.from("hello, not an image"), "notes.txt").expect(422);
      expect(text.body.code).toBe("UNSUPPORTED_IMAGE");
      // A text file named like an image is still refused: the bytes decide.
      await upload(tokens.staffA, {}, Buffer.from("<svg></svg>"), "fake.png").expect(422);
      const large = await upload(tokens.staffA, {}, Buffer.concat([JPEG, Buffer.alloc(5 * 1024 * 1024)])).expect(422);
      expect(large.body.code).toBe("FILE_TOO_LARGE");
      const missing = await http().post("/v1/uploads").set(bearer(tokens.staffA)).field("caption", "x").expect(422);
      expect(missing.body.code).toBe("FILE_REQUIRED");
    });

    it("returns 404 for unknown files", async () => {
      await http().get("/files/0123456789abcdef01234567").expect(404);
      await http().get("/files/not-an-id").expect(404);
      await http().get("/files/..%2F..%2Fetc%2Fpasswd").expect(404);
    });
  });

  describe("supplier uploads", () => {
    it("belong to the supplier that uploaded them", async () => {
      const mine = await upload(tokens.staffA, { caption: "Our warehouse" }).expect(201);
      expect(mine.body).toMatchObject({ kind: "upload", supplierId: supplierA, mimeType: "image/jpeg", textStatus: "pending" });

      const a = await http().get("/v1/uploads").set(bearer(tokens.staffA)).expect(200);
      expect(a.body.map((m: { id: string }) => m.id)).toEqual([mine.body.id]);
      const b = await http().get("/v1/uploads").set(bearer(tokens.staffB)).expect(200);
      expect(b.body).toEqual([]);
      // Uploads never appear in the library.
      const library = await http().get("/v1/library").set(bearer(tokens.staffB)).expect(200);
      expect(library.body.total).toBe(0);
    });

    it("need no moderation without a caption or description", async () => {
      const res = await upload(tokens.staffA).expect(201);
      expect(res.body).toMatchObject({ caption: null, description: null, textStatus: "approved" });
    });

    it("go back to moderation when their text changes", async () => {
      const res = await upload(tokens.staffA).expect(201);
      const edited = await http()
        .patch(`/v1/uploads/${res.body.id}`)
        .set(bearer(tokens.staffA))
        .send({ caption: "Bag of M400", description: "Delivered on pallets" })
        .expect(200);
      expect(edited.body).toMatchObject({ caption: t("Bag of M400"), description: t("Delivered on pallets"), textStatus: "pending" });
    });

    it("can't be seen, changed or deleted by another supplier", async () => {
      const res = await upload(tokens.staffA).expect(201);
      await http().patch(`/v1/uploads/${res.body.id}`).set(bearer(tokens.staffB)).send({ caption: "x" }).expect(404);
      await http().delete(`/v1/uploads/${res.body.id}`).set(bearer(tokens.staffB)).expect(404);
      await http().delete(`/v1/uploads/${res.body.id}`).set(bearer(tokens.staffA)).expect(204);
    });

    it("are uploaded for the supplier chosen by staff of several", async () => {
      await upload(tokens.both).expect(409);
      const res = await upload(tokens.both).set(as(supplierB)).expect(201);
      expect(res.body.supplierId).toBe(supplierB);
    });
  });

  describe("moderation", () => {
    it("lists pending supplier text for moderators only", async () => {
      const res = await upload(tokens.staffA, { caption: "Our warehouse" }).expect(201);
      await upload(tokens.staffB).expect(201);
      const queue = await http().get("/v1/moderation?status=pending").set(bearer(tokens.admin)).expect(200);
      expect(queue.body).toMatchObject({ total: 1, items: [{ id: res.body.id, supplierName: "Cement Yard" }] });
      await http().get("/v1/moderation").set(bearer(tokens.staffA)).expect(403);
    });

    it("rejects, edits or approves a caption and records who did it", async () => {
      const res = await upload(tokens.staffA, { caption: "Best cement in town!!! call now" }).expect(201);
      const url = `/v1/media/${res.body.id}`;

      const rejected = await http().patch(url).set(bearer(tokens.admin)).send({ textStatus: "rejected" }).expect(200);
      expect(rejected.body.textStatus).toBe("rejected");
      expect(rejected.body.moderatedAt).not.toBeNull();
      const queue = await http().get("/v1/moderation?status=pending").set(bearer(tokens.admin)).expect(200);
      expect(queue.body.total).toBe(0);

      // A moderator's own edit is approved.
      const edited = await http()
        .patch(url)
        .set(bearer(tokens.admin))
        .send({ caption: { en: "Cement M400", ru: "Цемент М400", tj: "Семент М400" } })
        .expect(200);
      expect(edited.body).toMatchObject({ caption: { ru: "Цемент М400" }, textStatus: "approved" });
      await http().patch(url).set(bearer(tokens.staffA)).send({ textStatus: "approved" }).expect(403);
    });

    it("deletes an image, its file and its use on products", async () => {
      const res = await upload(tokens.staffA).expect(201);
      const product = await prisma.product.create({
        data: { supplierId: supplierA, name: t("Cement"), attributes: t(""), price: 70, mediaId: res.body.id },
      });
      await http().delete(`/v1/media/${res.body.id}`).set(bearer(tokens.admin)).expect(204);
      expect((await prisma.product.findUniqueOrThrow({ where: { id: product.id } })).mediaId).toBeNull();
      await http().get(filePath(res.body.url)).expect(404);
    });

    it("deleting a library image clears node icons using it", async () => {
      const image = await addToLibrary().expect(201);
      const other = await addToLibrary().expect(201);
      const icon = (id: string) => `media:${id}`;
      await prisma.catalogNode.createMany({
        data: [
          { id: "home", level: "department", name: t("Home"), ancestorIds: [], icon: icon(image.body.id) },
          { id: "floors", level: "category", parentId: "home", name: t("Floors"), ancestorIds: ["home"], icon: icon(image.body.id) },
          { id: "walls", level: "category", parentId: "home", name: t("Walls"), ancestorIds: ["home"], icon: icon(other.body.id) },
        ],
      });
      await http().delete(`/v1/media/${image.body.id}`).set(bearer(tokens.admin)).expect(204);
      const icons = await prisma.catalogNode.findMany({
        where: { id: { in: ["home", "floors", "walls"] } },
        orderBy: { id: "asc" },
        select: { id: true, icon: true },
      });
      expect(icons).toEqual([
        { id: "floors", icon: null },
        { id: "home", icon: null },
        { id: "walls", icon: icon(other.body.id) },
      ]);
    });
  });
});
