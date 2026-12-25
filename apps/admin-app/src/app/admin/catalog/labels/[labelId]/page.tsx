import { ApiRequestError, type Admin } from "@stroybazaar/api-client";
import { Badge, Card, Field, inputClass, PageHeader, SubmitButton } from "@stroybazaar/ui";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { CatalogNameInputs } from "@/components/catalog-ui";
import { LocalizedInputs } from "@/components/console-ui";
import { isChoice, LabelFields } from "@/components/label-fields";
import { createValue, mergeValue, saveLabel, saveValue } from "@/lib/actions";
import { admin, unwrap } from "@/lib/api";
import { getI18n } from "@/lib/i18n";

const STATUS_TONES = { approved: "success", pending: "warning", retired: "neutral" } as const;

async function loadLabel(labelId: string) {
  return unwrap((await admin()).GET("/catalog/labels/{labelId}", { params: { path: { labelId } } })).catch((error: unknown) => {
    if (error instanceof ApiRequestError && error.status === 404) notFound();
    throw error;
  });
}

export async function generateMetadata({ params }: { params: Promise<{ labelId: string }> }): Promise<Metadata> {
  const [{ text }, page] = await Promise.all([getI18n(), loadLabel((await params).labelId)]);
  return { title: text(page.label.name) };
}

export default async function LabelPage({ params }: { params: Promise<{ labelId: string }> }) {
  const [{ t, text }, { label, values, subgroupCount }] = await Promise.all([getI18n(), loadLabel((await params).labelId)]);
  const used = values.some((v) => v.productCount > 0);
  const approved = values.filter((v) => v.status === "approved");

  const valueRow = (value: Admin["AdminValue"]) => (
    <details key={value.id} className="rounded-xl border border-stone-200 bg-white" open={value.needsReview.length > 0}>
      <summary className="flex cursor-pointer flex-wrap items-center gap-3 px-5 py-3">
        <span className="font-medium">{text(value.name)}</span>
        <code className="text-xs text-stone-500">{value.key}</code>
        <Badge tone={STATUS_TONES[value.status]}>{t(`valueStatus.${value.status}`)}</Badge>
        {value.suggestedBy && <span className="text-xs text-stone-500">{t("values.suggestedBy", { name: value.suggestedBy.name })}</span>}
        {value.needsReview.length > 0 && <Badge tone="warning">{t("catalog.flag.review", { languages: value.needsReview.join(", ") })}</Badge>}
        <span className="ml-auto text-sm text-stone-500">{t("catalog.productCount", { n: value.productCount })}</span>
      </summary>
      <div className="space-y-4 border-t border-stone-200 p-5">
        {value.status === "pending" ? (
          <p className="text-sm text-stone-600">
            {t("values.pendingHint")}{" "}
            <Link href="/admin/catalog/suggestions" className="font-medium underline">
              {t("catalog.tab.suggestions")}
            </Link>
          </p>
        ) : (
          <>
            <ActionForm action={saveValue} className="space-y-4">
              <input type="hidden" name="labelId" value={label.id} />
              <input type="hidden" name="valueKey" value={value.key} />
              <CatalogNameInputs name="name" label={t("field.name")} value={value.name} needsReview={value.needsReview} t={t} />
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label={t("field.sortOrder")}>
                  <input name="sortOrder" type="number" defaultValue={value.sortOrder} className={inputClass} />
                </Field>
                <Field label={t("values.status")} hint={t("values.retireHint")}>
                  <select name="status" defaultValue={value.status} className={inputClass}>
                    <option value="approved">{t("valueStatus.approved")}</option>
                    <option value="retired">{t("valueStatus.retired")}</option>
                  </select>
                </Field>
              </div>
              <SubmitButton size="sm">{t("common.save")}</SubmitButton>
            </ActionForm>
            {value.mergedIntoId === null && approved.some((v) => v.key !== value.key) && (
              <ActionForm action={mergeValue} className="flex flex-wrap items-end gap-3 border-t border-stone-100 pt-4">
                <input type="hidden" name="labelId" value={label.id} />
                <input type="hidden" name="valueKey" value={value.key} />
                <Field label={t("values.mergeInto")} hint={t("values.mergeHint")}>
                  <select name="into" required className={`${inputClass} w-64`}>
                    {approved
                      .filter((v) => v.key !== value.key)
                      .map((v) => (
                        <option key={v.key} value={v.key}>
                          {text(v.name)} ({v.key})
                        </option>
                      ))}
                  </select>
                </Field>
                <SubmitButton variant="secondary" size="sm">
                  {t("values.merge")}
                </SubmitButton>
              </ActionForm>
            )}
          </>
        )}
      </div>
    </details>
  );

  return (
    <div className="max-w-5xl space-y-6">
      <PageHeader
        title={text(label.name)}
        subtitle={`${label.id} · ${t(`family.${label.family}`)} · ${t(`fieldType.${label.fieldType}`)}${label.unit ? `, ${label.unit}` : ""} · ${t("labels.subgroupCount", { n: subgroupCount })}`}
      />

      <Card className="p-6">
        <h2 className="mb-4 font-semibold">{t("labels.edit")}</h2>
        <ActionForm action={saveLabel} className="space-y-4">
          <input type="hidden" name="labelId" value={label.id} />
          <CatalogNameInputs name="name" label={t("field.name")} value={label.name} needsReview={label.needsReview} t={t} />
          <LocalizedInputs name="description" label={t("field.description")} value={label.description ?? undefined} t={t} required={false} />
          <LabelFields label={label} inUse={used} t={t} />
          <SubmitButton>{t("common.save")}</SubmitButton>
        </ActionForm>
      </Card>

      {isChoice(label.fieldType) && (
        <section className="space-y-3">
          <h2 className="font-semibold">{t("labels.values")}</h2>
          {values.map(valueRow)}
          <Card className="p-6">
            <h3 className="mb-4 font-semibold">{t("values.new")}</h3>
            <ActionForm action={createValue} className="space-y-4">
              <input type="hidden" name="labelId" value={label.id} />
              <Field label={t("field.slug")} hint={t("catalog.keyHint")}>
                <input name="key" required pattern="[a-z0-9]+(-[a-z0-9]+)*" className={inputClass} />
              </Field>
              <CatalogNameInputs name="name" label={t("field.name")} t={t} />
              <SubmitButton>{t("common.create")}</SubmitButton>
            </ActionForm>
          </Card>
        </section>
      )}
    </div>
  );
}
