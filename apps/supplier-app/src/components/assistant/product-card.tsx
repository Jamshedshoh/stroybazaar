"use client";

import { specsFromForm, toSubgroupField, type AgentApi, type SupplierApi } from "@stroybazaar/api-client";
import { productNeeds, specsForMove, unitChoices, type ProductDraft } from "@stroybazaar/shared";
import { Alert, buttonClass, Card, cx, Field, inputClass } from "@stroybazaar/ui";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { loadSubgroup, loadUnits } from "@/lib/actions";
import { useI18n } from "../i18n-provider";
import { SpecFields } from "../spec-fields";
import { SubgroupPicker } from "../subgroup-picker";
import { ask, AssistantError, photoUrl, type CardRow } from "./client";

type Product = AgentApi["ProductCard"];
type Subgroup = SupplierApi["SupplierSubgroup"];
type Unit = SupplierApi["SellUnit"];

const NEEDS = ["name", "subgroup", "unit", "classNote", "price", "stock"] as const;
const CODES = ["PHOTO_FAILED", "UNAVAILABLE", "CARD_INCOMPLETE"] as const;

export function ProductCard({ row, card, supplierId, onCard, onStale }: { row: CardRow; card: Product; supplierId: string; onCard: (card: CardRow) => void; onStale: () => void }) {
  const { t, text, money, number } = useI18n();
  // What the supplier changed here; sent with the tap. After a try the stored card holds it.
  const [edited, setEdited] = useState<Product | null>(null);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);

  const shown = edited ?? card;
  const { draft } = shown;
  const usable = row.status === "open" || row.status === "failed";
  const inProgress = saving || row.status === "saving";
  const code = error ?? (row.status === "failed" ? (row.error ?? "other") : null);

  const add = async () => {
    if (busy.current) return;
    busy.current = true;
    setSaving(true);
    setError(null);
    try {
      onCard(await ask<CardRow>(`cards/${row.id}/approve`, supplierId, edited ? { draft: edited.draft } : {}));
    } catch (failure) {
      const failed = failure instanceof AssistantError ? failure : null;
      if (failed?.code === "CARD_INCOMPLETE") setEdited({ ...shown, needs: (failed.details?.needs as string[]) ?? shown.needs });
      if (failed?.code !== "CARD_NOT_OPEN") setError(failed?.code === "CARD_INCOMPLETE" || failed?.code === "VALIDATION_ERROR" ? failed.code : "UNAVAILABLE");
      // It may have been saved before the connection was cut.
      if (failed?.code !== "CARD_INCOMPLETE") onStale();
    } finally {
      busy.current = false;
      setSaving(false);
    }
  };

  if (editing && usable) {
    return (
      <Editor
        product={shown}
        supplierId={supplierId}
        photoId={card.draft.photoId}
        onCancel={() => setEditing(false)}
        onDone={(next) => {
          setEdited(next);
          setError(null);
          setEditing(false);
        }}
      />
    );
  }

  const missing = (need: string) => usable && shown.needs.includes(need);
  const mark = "rounded bg-amber-100 px-1 font-medium text-amber-900";
  const needNames = shown.needs.map((need) => {
    const known = NEEDS.find((n) => n === need);
    return t(known ? `assistant.need.${known}` : "assistant.need.spec");
  });
  const link = "font-medium text-brand-700 hover:underline";

  return (
    <Card className={cx("space-y-2 p-3 text-sm", row.status === "replaced" && "opacity-60")}>
      <div className="flex gap-3">
        {draft.photoId && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={photoUrl(draft.photoId, supplierId)} alt="" className="h-16 w-16 shrink-0 rounded-lg border border-stone-200 object-cover" />
        )}
        <div className="min-w-0 flex-1 space-y-0.5">
          <p className="font-semibold break-words">{text(draft.name) || <span className={mark}>{t("assistant.need.name")}</span>}</p>
          <p className="text-xs text-stone-500">{shown.path.length ? shown.path.map((node) => text(node)).join(" › ") : <span className={mark}>{t("assistant.card.noSubgroup")}</span>}</p>
          <p>
            {draft.price === null ? (
              <span className={mark}>{t("assistant.card.noPrice")}</span>
            ) : (
              <>
                {money(draft.price)}
                {shown.unit && ` / ${text(shown.unit)}`}
              </>
            )}
            {" · "}
            {draft.stock === null ? <span className={missing("stock") ? mark : undefined}>{t("assistant.card.noStock")}</span> : t("assistant.card.stock", { n: number(draft.stock) })}
          </p>
        </div>
      </div>

      {row.status === "done" ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Alert tone="success">{t("assistant.card.added")}</Alert>
          <Link href={`/products/${row.resultId}`} className={link}>
            {t("assistant.card.openProduct")}
          </Link>
        </div>
      ) : row.status === "replaced" ? (
        <p className="text-stone-500">{t("assistant.card.replaced")}</p>
      ) : row.status === "unknown" ? (
        <>
          <Alert tone="warning">{t("assistant.card.unknown")}</Alert>
          <Link href="/products" className={link}>
            {t("assistant.card.openProducts")}
          </Link>
        </>
      ) : (
        <>
          {draft.price !== null && draft.priceSource === "photo" && <Alert tone="warning">{t("assistant.card.fromPhoto")}</Alert>}
          {shown.similar.length > 0 && (
            <div className="text-stone-600">
              {t("assistant.card.similar")}
              <ul>
                {shown.similar.map((product) => (
                  <li key={product.id}>
                    <Link href={`/products/${product.id}`} className={link}>
                      {text(product.name)}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {shown.needs.length > 0 && <p className="text-amber-800">{t("assistant.card.needs", { what: [...new Set(needNames)].join(", ") })}</p>}
          {code && !inProgress && <Alert>{t(`assistant.error.${CODES.find((c) => c === code) ?? "other"}`)}</Alert>}
          <div className="flex gap-2">
            <button type="button" disabled={inProgress || shown.needs.length > 0} onClick={() => void add()} className={buttonClass("primary", "sm")}>
              {inProgress ? t("assistant.card.saving") : t("assistant.card.add")}
            </button>
            <button type="button" disabled={inProgress} onClick={() => setEditing(true)} className={buttonClass("secondary", "sm")}>
              {t("assistant.card.change")}
            </button>
          </div>
        </>
      )}
    </Card>
  );
}

/** "72,5" or "1 500" as a number; null for an empty field, NaN for anything else. */
const readNumber = (value: string) => (value.trim() ? Number(value.replace(/\s/g, "").replace(",", ".")) : null);

function Editor({ product, supplierId, photoId, onCancel, onDone }: { product: Product; supplierId: string; photoId: string | null; onCancel: () => void; onDone: (next: Product) => void }) {
  const { t, text, locale } = useI18n();
  const { draft } = product;
  const [units, setUnits] = useState<Unit[] | null>(null);
  const [subgroup, setSubgroup] = useState<Subgroup | null>(null);
  const [failed, setFailed] = useState(false);
  const [wrong, setWrong] = useState<string[]>([]);

  useEffect(() => {
    let gone = false;
    Promise.all([loadUnits(), draft.subgroupId ? loadSubgroup(draft.subgroupId) : null]).then(
      ([list, found]) => {
        if (gone) return;
        setSubgroup(found);
        setUnits(list);
      },
      () => !gone && setFailed(true),
    );
    return () => {
      gone = true;
    };
  }, [draft.subgroupId]);

  if (!units) {
    return (
      <Card className="space-y-2 p-3 text-sm">
        {failed ? <Alert>{t("common.error")}</Alert> : <p className="text-stone-500">{t("assistant.loading")}</p>}
        <button type="button" onClick={onCancel} className={buttonClass("secondary", "sm")}>
          {t("assistant.card.cancel")}
        </button>
      </Card>
    );
  }

  // The assistant's card has no place for a new value awaiting review: the full form has.
  const labels = subgroup?.labels.map((label) => ({ ...label, allowSuggestions: false })) ?? [];

  const done = (form: FormData) => {
    const get = (name: string) => String(form.get(name) ?? "").trim();
    const price = readNumber(get("price"));
    const stock = readNumber(get("stock"));
    const { specs } = specsFromForm(form, labels);
    const bad = [
      ...(price !== null && !(price > 0) ? ["price"] : []),
      ...(stock !== null && !(Number.isInteger(stock) && stock >= 0) ? ["stock"] : []),
      ...labels.filter((label) => label.fieldType === "number" && typeof specs[label.key] === "string").map((label) => `spec:${label.key}`),
    ];
    setWrong(bad);
    if (bad.length) return;
    const unit = units.find((u) => u.id === get("unitId"));
    const next: ProductDraft = {
      ...draft,
      name: { ...draft.name, [locale]: get("name") },
      subgroupId: subgroup?.id ?? null,
      unitId: unit?.id ?? null,
      specs,
      classNote: subgroup?.fallback ? get("classNote") || null : null,
      price,
      priceSource: price === draft.price ? draft.priceSource : "typed",
      stock,
      photoId: photoId && form.get("photo") ? photoId : null,
    };
    onDone({
      ...product,
      draft: next,
      path: subgroup?.path.map((node) => node.name) ?? [],
      unit: unit?.name ?? null,
      needs: productNeeds(next, labels.map(toSubgroupField), subgroup?.fallback),
    });
  };

  const decimal = (value: number | null) => (value === null ? "" : locale === "en" ? String(value) : String(value).replace(".", ","));
  const mark = (need: string) => cx(inputClass, (product.needs.includes(need) || wrong.includes(need)) && "border-amber-400! bg-amber-50!");
  return (
    <Card className="p-3">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          done(new FormData(event.currentTarget));
        }}
        className="space-y-4 text-sm"
      >
        <Field label={t("field.name")}>
          <input name="name" required maxLength={200} defaultValue={draft.name[locale]} className={mark("name")} />
        </Field>
        <div className="space-y-1.5">
          <span className="font-medium text-stone-700">{t("field.subgroup")}</span>
          <SubgroupPicker value={subgroup} onChange={setSubgroup} />
        </div>
        {subgroup?.fallback && (
          <Field label={t("field.classNote")}>
            <input name="classNote" required maxLength={200} defaultValue={draft.classNote ?? ""} className={mark("classNote")} />
          </Field>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field label={t("field.price")}>
            <input name="price" inputMode="decimal" defaultValue={decimal(draft.price)} aria-invalid={wrong.includes("price")} className={mark("price")} />
          </Field>
          <Field label={t("field.stock")}>
            <input name="stock" inputMode="numeric" defaultValue={draft.stock ?? ""} aria-invalid={wrong.includes("stock")} className={mark("stock")} />
          </Field>
        </div>
        {wrong.length > 0 && <Alert>{t("specs.notNumber")}</Alert>}
        <Field label={t("field.unit")}>
          <select name="unitId" defaultValue={draft.unitId ?? ""} className={mark("unit")}>
            <option value="">{t("specs.choose")}</option>
            {unitChoices(units, null).map((unit) => (
              <option key={unit.id} value={unit.id}>
                {text(unit.name)}
              </option>
            ))}
          </select>
        </Field>
        {subgroup && (
          <SpecFields
            key={subgroup.id}
            narrow
            labels={labels}
            initial={(draft.subgroupId === subgroup.id ? draft.specs : specsForMove(draft.specs as SupplierApi["Product"]["specs"], labels.map(toSubgroupField))) as SupplierApi["Product"]["specs"]}
          />
        )}
        {photoId && (
          <label className="flex items-center gap-2">
            <input type="checkbox" name="photo" defaultChecked={!!draft.photoId} className="h-4 w-4 accent-brand-600" />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photoUrl(photoId, supplierId)} alt="" className="h-10 w-10 rounded border border-stone-200 object-cover" />
            {t("assistant.card.usePhoto")}
          </label>
        )}
        <div className="flex gap-2">
          <button type="submit" className={buttonClass("primary", "sm")}>
            {t("assistant.card.apply")}
          </button>
          <button type="button" onClick={onCancel} className={buttonClass("secondary", "sm")}>
            {t("assistant.card.cancel")}
          </button>
        </div>
      </form>
    </Card>
  );
}
