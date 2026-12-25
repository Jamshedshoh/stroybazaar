import { ApiRequestError, type Admin } from "@stroybazaar/api-client";
import { Card, Field, inputClass, PageHeader, SubmitButton } from "@stroybazaar/ui";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { NodePath } from "@/components/catalog-ui";
import { isChoice } from "@/components/label-fields";
import { removeTypeLabel, saveTypeLabel } from "@/lib/actions";
import { admin, unwrap } from "@/lib/api";
import { getI18n } from "@/lib/i18n";

const REQUIREMENTS: Admin["Requirement"][] = ["required", "conditional", "recommended", "optional"];

async function loadType(nodeId: string) {
  const page = await unwrap((await admin()).GET("/catalog/nodes/{nodeId}", { params: { path: { nodeId } } })).catch((error: unknown) => {
    if (error instanceof ApiRequestError && error.status === 404) notFound();
    throw error;
  });
  if (page.node.level !== "productType" || page.node.linkToId) notFound();
  return page;
}

export async function generateMetadata({ params }: { params: Promise<{ nodeId: string }> }): Promise<Metadata> {
  const [{ t, text }, page] = await Promise.all([getI18n(), loadType((await params).nodeId)]);
  return { title: `${text(page.node.name)}: ${t("typeLabels.title")}` };
}

export default async function TypeLabelsPage({ params }: { params: Promise<{ nodeId: string }> }) {
  const { nodeId } = await params;
  const client = await admin();
  const [i18n, { node, path }, rows, labels] = await Promise.all([
    getI18n(),
    loadType(nodeId),
    unwrap(client.GET("/catalog/types/{typeId}/labels", { params: { path: { typeId: nodeId } } })),
    unwrap(client.GET("/catalog/labels")),
  ]);
  const { t, text } = i18n;
  // Every choice label's values, for the offered values and the conditions.
  const choiceIds = rows.filter((row) => isChoice(row.fieldType)).map((row) => row.labelId);
  const pages = await Promise.all(choiceIds.map((labelId) => unwrap(client.GET("/catalog/labels/{labelId}", { params: { path: { labelId } } }))));
  const approved = new Map(pages.map((page) => [page.label.id, page.values.filter((v) => v.status === "approved")]));
  const unused = labels.filter((label) => !rows.some((row) => row.labelId === label.id));
  const nextOrder = Math.max(-1, ...rows.map((row) => row.sortOrder)) + 1;

  const check = (name: string, label: string, checked: boolean) => (
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" name={name} defaultChecked={checked} />
      {label}
    </label>
  );

  const rule = (row: Admin["AdminTypeLabel"] | null) => {
    const conditions = rows.filter((other) => other.labelId !== row?.labelId && approved.has(other.labelId));
    const values = row ? approved.get(row.labelId) : undefined;
    return (
      <>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label={t("typeLabels.requirement")}>
            <select name="requirement" defaultValue={row?.requirement ?? "optional"} className={inputClass}>
              {REQUIREMENTS.map((r) => (
                <option key={r} value={r}>
                  {t(`requirement.${r}`)}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t("typeLabels.condition")} hint={t("typeLabels.conditionHint")}>
            <select name="condition" defaultValue={row?.condition ? `${row.condition.label}=${row.condition.value}` : ""} className={inputClass}>
              <option value="">{t("common.none")}</option>
              {conditions.map((other) => (
                <optgroup key={other.labelId} label={text(other.name)}>
                  {approved.get(other.labelId)!.map((v) => (
                    <option key={v.key} value={`${other.labelId}=${v.key}`}>
                      {text(other.name)}: {text(v.name)}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </Field>
          <Field label={t("field.sortOrder")}>
            <input name="sortOrder" type="number" defaultValue={row?.sortOrder ?? nextOrder} className={inputClass} />
          </Field>
        </div>
        <div className="flex flex-wrap gap-4">
          {check("filter", t("typeLabels.filter"), row?.filter ?? false)}
          {check("shownOnPage", t("typeLabels.shownOnPage"), row?.shownOnPage ?? true)}
        </div>
        {values && values.length > 0 && (
          <fieldset>
            <legend className="mb-1.5 text-sm font-medium text-stone-700">{t("typeLabels.values")}</legend>
            <p className="mb-2 text-xs text-stone-500">{t("typeLabels.valuesHint")}</p>
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              {values.map((v) => (
                <label key={v.key} className="flex items-center gap-1.5 text-sm">
                  <input type="checkbox" name="values" value={v.key} defaultChecked={row!.values.includes(v.key)} />
                  {text(v.name)}
                </label>
              ))}
            </div>
          </fieldset>
        )}
      </>
    );
  };

  return (
    <div className="max-w-5xl space-y-6">
      <div className="space-y-2">
        <span className="flex flex-wrap items-center gap-1 text-sm text-stone-500">
          <Link href="/admin/catalog" className="hover:text-stone-900 hover:underline">
            {t("catalog.title")}
          </Link>
          <span aria-hidden>›</span>
          <NodePath path={path} i18n={i18n} linkLast />
        </span>
        <PageHeader title={`${text(node.name)}: ${t("typeLabels.title")}`} subtitle={t("typeLabels.intro")} />
      </div>

      {rows.length === 0 && <Card className="px-6 py-10 text-center text-stone-500">{t("typeLabels.empty")}</Card>}
      {rows.map((row) => (
        <Card key={row.labelId} className="space-y-4 p-6">
          <div className="flex flex-wrap items-baseline gap-2">
            <Link href={`/admin/catalog/labels/${row.labelId}`} className="font-semibold hover:underline">
              {text(row.name)}
            </Link>
            <code className="text-xs text-stone-500">{row.labelId}</code>
            <span className="text-sm text-stone-500">
              {row.family} · {t(`fieldType.${row.fieldType}`)}
              {row.unit && `, ${row.unit}`}
            </span>
          </div>
          <ActionForm action={saveTypeLabel} className="space-y-4">
            <input type="hidden" name="typeId" value={node.id} />
            <input type="hidden" name="labelId" value={row.labelId} />
            {rule(row)}
            <SubmitButton size="sm">{t("common.save")}</SubmitButton>
          </ActionForm>
          <ActionForm action={removeTypeLabel} className="space-y-2 border-t border-stone-100 pt-4" successMessage={false} confirmLabel={t("typeLabels.removeAnyway")}>
            <input type="hidden" name="typeId" value={node.id} />
            <input type="hidden" name="labelId" value={row.labelId} />
            <SubmitButton variant="ghost" size="sm">
              {t("typeLabels.remove")}
            </SubmitButton>
          </ActionForm>
        </Card>
      ))}

      {unused.length > 0 && (
        <Card className="space-y-4 p-6">
          <h2 className="font-semibold">{t("typeLabels.add")}</h2>
          <ActionForm action={saveTypeLabel} className="space-y-4">
            <input type="hidden" name="typeId" value={node.id} />
            <Field label={t("typeLabels.label")}>
              <select name="labelId" required className={inputClass}>
                {unused.map((label) => (
                  <option key={label.id} value={label.id}>
                    {text(label.name)} ({label.id}, {label.family})
                  </option>
                ))}
              </select>
            </Field>
            {rule(null)}
            <SubmitButton>{t("typeLabels.addButton")}</SubmitButton>
          </ActionForm>
        </Card>
      )}
    </div>
  );
}
