import { ApiRequestError, createSupplierClient, toSubgroupField, unwrap } from "@stroybazaar/api-client";
import { prisma, type Prisma } from "@stroybazaar/db";
import { conflict, notFound, unprocessable } from "@stroybazaar/server";
import { productNeeds, type AssistantCard, type OrderMoveCard, type ProductCard, type ProductDraft } from "@stroybazaar/shared";
import { isSavingLost } from "./conversations";
import type { Caller } from "./mcp";

export type SaveOptions = { supplierApiUrl: string; mediaApiUrl: string };
type Row = Prisma.AssistantCardGetPayload<object>;
type Outcome = { status: "done"; resultId: string } | { status: "failed" | "unknown"; error: string };

const READ_MS = 10_000;
const SAVE_MS = 30_000;

/** Nothing was listening, so nothing was saved. Any other cut may have come after saving. */
const neverArrived = (error: unknown) => (error as { cause?: { code?: string } } | null)?.cause?.code === "ECONNREFUSED";

const log = (what: string, error: unknown) =>
  console.error(`${what}: ${error instanceof ApiRequestError ? `${error.status} ${error.code}` : error instanceof Error ? error.name : "error"}`);

/** The draft checked against the catalog as it is now, whatever the card said when it was prepared. */
async function checkDraft(card: ProductCard, draft: ProductDraft, options: SaveOptions, caller: Caller): Promise<ProductCard> {
  const api = createSupplierClient(options.supplierApiUrl, caller.token, caller.supplierId);
  const signal = AbortSignal.timeout(READ_MS);
  const missingIsNull = (error: unknown) => {
    if (error instanceof ApiRequestError && error.status === 404 && error.code === "NOT_FOUND") return null;
    throw error;
  };
  const [subgroup, units] = await Promise.all([
    draft.subgroupId ? unwrap(api.GET("/catalog/subgroups/{subgroupId}", { params: { path: { subgroupId: draft.subgroupId } }, signal })).catch(missingIsNull) : null,
    unwrap(api.GET("/units", { signal })),
  ]);
  const unit = units.find((u) => u.id === draft.unitId);
  // A subgroup or unit that is gone has to be chosen again.
  const checked = { ...draft, subgroupId: subgroup?.id ?? null, unitId: unit?.id ?? null };
  return {
    ...card,
    draft: checked,
    path: subgroup?.path.map((node) => node.name) ?? [],
    unit: unit?.name ?? null,
    needs: productNeeds(checked, subgroup?.labels.map(toSubgroupField) ?? [], subgroup?.fallback),
  };
}

async function uploadPhoto(fileId: string, options: SaveOptions, caller: Caller): Promise<string> {
  const file = await prisma.assistantFile.findUniqueOrThrow({ where: { id: fileId } });
  const form = new FormData();
  form.append("file", new Blob([new Uint8Array(file.bytes)], { type: file.mime }), `photo.${file.mime.split("/")[1]}`);
  const response = await fetch(`${options.mediaApiUrl}/uploads`, {
    method: "POST",
    headers: { Authorization: `Bearer ${caller.token}`, "X-Supplier-Id": caller.supplierId },
    body: form,
    signal: AbortSignal.timeout(SAVE_MS),
  });
  if (!response.ok) throw new ApiRequestError(response.status, "UPLOAD_REFUSED", "The photo wasn't accepted.");
  return ((await response.json()) as { id: string }).id;
}

async function addProduct(row: Row, draft: ProductDraft, mediaId: string | null, options: SaveOptions, caller: Caller): Promise<Outcome> {
  if (draft.photoId && !mediaId) {
    try {
      mediaId = await uploadPhoto(draft.photoId, options, caller);
      await prisma.assistantCard.update({ where: { id: row.id }, data: { mediaId } });
    } catch (error) {
      log("assistant photo upload failed", error);
      return { status: "failed", error: "PHOTO_FAILED" };
    }
  }
  const { name, attributes, subgroupId, unitId, specs, classNote, price, stock } = draft;
  const api = createSupplierClient(options.supplierApiUrl, caller.token, caller.supplierId);
  try {
    const product = await unwrap(
      api.POST("/products", {
        body: { name, attributes, subgroupId: subgroupId!, unitId: unitId!, specs, classNote, price: price!, stock: stock!, mediaId, wholesaleTiers: [], active: true },
        signal: AbortSignal.timeout(SAVE_MS),
      }),
    );
    return { status: "done", resultId: product.id };
  } catch (error) {
    if (error instanceof ApiRequestError && error.status < 500) return { status: "failed", error: error.code };
    log("assistant product save failed", error);
    return neverArrived(error) ? { status: "failed", error: "UNAVAILABLE" } : { status: "unknown", error: "UNAVAILABLE" };
  }
}

async function moveOrder(card: OrderMoveCard, options: SaveOptions, caller: Caller): Promise<Outcome> {
  const api = createSupplierClient(options.supplierApiUrl, caller.token, caller.supplierId);
  try {
    await unwrap(api.PATCH("/orders/{orderId}", { params: { path: { orderId: card.orderId } }, body: { status: card.to }, signal: AbortSignal.timeout(SAVE_MS) }));
    return { status: "done", resultId: card.orderId };
  } catch (error) {
    // Trying again is safe: supplier-api moves an order only from the step before.
    if (error instanceof ApiRequestError && error.status < 500) {
      return { status: "failed", error: error.code === "INVALID_STATUS_TRANSITION" ? "ORDER_CHANGED" : error.code };
    }
    log("assistant order move failed", error);
    return { status: "failed", error: "UNAVAILABLE" };
  }
}

/** Saves a card its owner tapped, through supplier-api and as them. The only place where the assistant's work is saved. */
export async function approveCard(row: Row, edited: ProductDraft | undefined, options: SaveOptions, caller: Caller): Promise<void> {
  const notOpen = () => conflict("CARD_NOT_OPEN", "This card can't be used any more. Reload the chat.");
  if (isSavingLost(row)) await prisma.assistantCard.updateMany({ where: { id: row.id, status: "saving" }, data: { status: "unknown", error: "UNAVAILABLE" } });
  if (row.status !== "open" && row.status !== "failed") throw notOpen();

  let card = row.card as unknown as AssistantCard;
  let mediaId: string | null = null;
  if (card.kind === "product") {
    const draft = edited ?? card.draft;
    if (draft.photoId && !(await prisma.assistantFile.count({ where: { id: draft.photoId, conversationId: row.conversationId } }))) throw notFound("Photo");
    // An earlier try's upload, unless the picture is another one now.
    if (draft.photoId === card.draft.photoId) mediaId = draft.photoId && row.mediaId;
    card = await checkDraft(card, draft, options, caller);
    if (card.needs.length) throw unprocessable("CARD_INCOMPLETE", "Something is still missing.", { needs: card.needs });
  }

  // Whoever changes the status first saves; a second tap finds the card taken.
  const claimed = await prisma.assistantCard.updateMany({
    where: { id: row.id, status: row.status },
    data: { status: "saving", savingSince: new Date(), error: null, mediaId, card: card as unknown as Prisma.InputJsonValue },
  });
  if (!claimed.count) throw notOpen();
  const outcome = card.kind === "product" ? await addProduct(row, card.draft, mediaId, options, caller) : await moveOrder(card, options, caller);
  await prisma.assistantCard.update({ where: { id: row.id }, data: { savingSince: null, ...outcome } });
}
