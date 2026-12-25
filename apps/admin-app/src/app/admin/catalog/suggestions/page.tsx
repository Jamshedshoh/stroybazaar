import { Card, Field, inputClass, PageHeader, SubmitButton } from "@stroybazaar/ui";
import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { CatalogNameInputs, NodePath } from "@/components/catalog-ui";
import { approveSuggestion, mergeSuggestion, moveProduct, rejectSuggestion } from "@/lib/actions";
import { admin, unwrap } from "@/lib/api";
import { subgroupsUnder } from "@/lib/catalog";
import { getI18n } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("catalog.tab.suggestions") };
}

export default async function SuggestionsPage() {
  const client = await admin();
  const [i18n, { values, fallbacks }] = await Promise.all([getI18n(), unwrap(client.GET("/catalog/suggestions"))]);
  const { t, text } = i18n;
  // The labels' approved values to merge into, and the subgroups of each fallback's category to move to.
  const labelIds = [...new Set(values.map((v) => v.label))];
  const categoryOf = (path: { id: string }[]) => path[0]?.id;
  const categoryIds = [...new Set(fallbacks.map((f) => categoryOf(f.subgroup.path)).filter((id): id is string => !!id))];
  const [labelPages, categorySubgroups] = await Promise.all([
    Promise.all(labelIds.map((labelId) => unwrap(client.GET("/catalog/labels/{labelId}", { params: { path: { labelId } } })))),
    Promise.all(categoryIds.map(subgroupsUnder)),
  ]);
  const labels = new Map(labelPages.map((page) => [page.label.id, page]));
  const subgroupsIn = new Map(categoryIds.map((id, i) => [id, categorySubgroups[i]!]));

  return (
    <div className="max-w-5xl space-y-8">
      <PageHeader title={t("catalog.tab.suggestions")} subtitle={t("suggestions.intro")} />

      <section className="space-y-3">
        <h2 className="font-semibold">{t("suggestions.values", { n: values.length })}</h2>
        {values.length === 0 && <Card className="px-6 py-8 text-center text-stone-500">{t("suggestions.noValues")}</Card>}
        {values.map((value) => {
          const label = labels.get(value.label);
          const into = label?.values.filter((v) => v.status === "approved") ?? [];
          return (
            <Card key={value.id} className="space-y-4 p-5">
              <div className="flex flex-wrap items-baseline gap-2">
                <span className="text-lg font-semibold">“{value.text}”</span>
                <span className="text-sm text-stone-500">
                  {t("suggestions.forLabel")}{" "}
                  <Link href={`/admin/catalog/labels/${value.label}`} className="font-medium text-stone-700 hover:underline">
                    {label ? text(label.label.name) : value.label}
                  </Link>
                </span>
                <span className="ml-auto text-sm text-stone-500">{value.supplier ? t("values.suggestedBy", { name: value.supplier.name }) : ""}</span>
              </div>
              {value.products.length > 0 && (
                <p className="text-sm text-stone-600">
                  {t("suggestions.usedOn")} {value.products.map((p) => text(p.name)).join(", ")}
                </p>
              )}
              <ActionForm action={approveSuggestion} className="space-y-3">
                <input type="hidden" name="valueId" value={value.id} />
                <Field label={t("suggestions.key")} hint={t("suggestions.keyHint")}>
                  <input name="key" pattern="[a-z0-9]+(-[a-z0-9]+)*" placeholder={value.key} className={`${inputClass} w-72`} />
                </Field>
                <CatalogNameInputs name="name" label={t("field.name")} value={{ en: value.text, ru: value.text, tj: value.text }} t={t} />
                <SubmitButton size="sm">{t("suggestions.approve")}</SubmitButton>
              </ActionForm>
              <div className="grid gap-4 border-t border-stone-100 pt-4 sm:grid-cols-2">
                {into.length > 0 && (
                  <ActionForm action={mergeSuggestion} className="flex flex-wrap items-end gap-2">
                    <input type="hidden" name="valueId" value={value.id} />
                    <Field label={t("values.mergeInto")}>
                      <select name="into" required className={`${inputClass} w-56`}>
                        {into.map((v) => (
                          <option key={v.key} value={v.key}>
                            {text(v.name)}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <SubmitButton variant="secondary" size="sm">
                      {t("values.merge")}
                    </SubmitButton>
                  </ActionForm>
                )}
                <ActionForm action={rejectSuggestion} className="flex flex-wrap items-end gap-2">
                  <input type="hidden" name="valueId" value={value.id} />
                  <Field label={t("suggestions.reason")} hint={t("suggestions.reasonHint")}>
                    <input name="reason" required maxLength={300} className={`${inputClass} w-64`} />
                  </Field>
                  <SubmitButton variant="danger" size="sm">
                    {t("suggestions.reject")}
                  </SubmitButton>
                </ActionForm>
              </div>
            </Card>
          );
        })}
      </section>

      <section className="space-y-3">
        <h2 className="font-semibold">{t("suggestions.fallbacks", { n: fallbacks.length })}</h2>
        <p className="text-sm text-stone-500">{t("suggestions.fallbacksHint")}</p>
        {fallbacks.length === 0 && <Card className="px-6 py-8 text-center text-stone-500">{t("suggestions.noFallbacks")}</Card>}
        {fallbacks.map(({ product, supplier, subgroup }) => {
          const categoryId = categoryOf(subgroup.path);
          const options = (categoryId && subgroupsIn.get(categoryId)) || [];
          return (
            <Card key={product.id} className="space-y-3 p-5">
              <div className="flex flex-wrap items-baseline gap-2">
                <span className="font-semibold">{text(product.name)}</span>
                <span className="text-sm text-stone-500">{supplier.name}</span>
                <span className="ml-auto">
                  <NodePath path={subgroup.path} i18n={i18n} linkLast />
                </span>
              </div>
              <p className="rounded-lg bg-stone-50 px-3 py-2 text-sm">
                <span className="text-stone-500">{t("suggestions.classNote")}</span> {product.classNote ?? "—"}
              </p>
              <ActionForm action={moveProduct} className="flex flex-wrap items-end gap-2">
                <input type="hidden" name="productId" value={product.id} />
                <Field label={t("suggestions.moveTo")} hint={t("suggestions.moveToHint")}>
                  <input name="subgroupId" required list={`subgroups-${product.id}`} className={`${inputClass} w-72`} />
                </Field>
                <datalist id={`subgroups-${product.id}`}>
                  {options.map((option) => (
                    <option key={option.id} value={option.id}>
                      {text(option.name)}
                    </option>
                  ))}
                </datalist>
                <SubmitButton variant="secondary" size="sm">
                  {t("suggestions.move")}
                </SubmitButton>
              </ActionForm>
            </Card>
          );
        })}
      </section>
    </div>
  );
}
