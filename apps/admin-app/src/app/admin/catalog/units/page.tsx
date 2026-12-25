import { Badge, Card, Field, inputClass, PageHeader, SubmitButton } from "@stroybazaar/ui";
import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { CatalogNameInputs } from "@/components/catalog-ui";
import { createUnit, saveUnit } from "@/lib/actions";
import { admin, unwrap } from "@/lib/api";
import { getI18n } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("catalog.units") };
}

export default async function UnitsPage() {
  const [{ t, text }, units] = await Promise.all([getI18n(), unwrap((await admin()).GET("/catalog/units"))]);

  return (
    <div className="max-w-4xl space-y-6">
      <div className="space-y-2">
        <Link href="/admin/catalog" className="text-sm text-stone-500 hover:text-stone-900 hover:underline">
          ‹ {t("catalog.title")}
        </Link>
        <PageHeader title={t("catalog.units")} subtitle={t("units.intro")} />
      </div>

      <Card className="p-6">
        <h2 className="mb-4 font-semibold">{t("units.new")}</h2>
        <ActionForm action={createUnit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t("field.slug")} hint={t("catalog.keyHint")}>
              <input name="id" required pattern="[a-z0-9]+(-[a-z0-9]+)*" placeholder="kg" className={inputClass} />
            </Field>
            <Field label={t("units.aliases")} hint={t("units.aliasesHint")}>
              <input name="aliases" placeholder="кг, kilo" className={inputClass} />
            </Field>
          </div>
          <CatalogNameInputs name="name" label={t("field.name")} t={t} />
          <SubmitButton>{t("common.create")}</SubmitButton>
        </ActionForm>
      </Card>

      <div className="space-y-3">
        {units.map((unit) => (
          <details key={unit.id} className="rounded-xl border border-stone-200 bg-white" open={unit.needsReview.length > 0}>
            <summary className="flex cursor-pointer flex-wrap items-center gap-3 px-5 py-3">
              <span className="font-medium">{text(unit.name)}</span>
              <code className="text-xs text-stone-500">{unit.id}</code>
              {unit.hidden && <Badge tone="danger">{t("catalog.flag.hidden")}</Badge>}
              {unit.needsReview.length > 0 && (
                <Badge tone="warning">{t("catalog.flag.review", { languages: unit.needsReview.join(", ") })}</Badge>
              )}
              <span className="ml-auto text-sm text-stone-500">{t("catalog.productCount", { n: unit.productCount })}</span>
            </summary>
            <ActionForm action={saveUnit} className="space-y-4 border-t border-stone-200 p-5">
              <input type="hidden" name="unitId" value={unit.id} />
              <CatalogNameInputs name="name" label={t("field.name")} value={unit.name} needsReview={unit.needsReview} t={t} />
              <div className="grid gap-4 sm:grid-cols-3">
                <Field label={t("units.aliases")} hint={t("units.aliasesHint")}>
                  <input name="aliases" defaultValue={unit.aliases.join(", ")} className={inputClass} />
                </Field>
                <Field label={t("field.sortOrder")}>
                  <input name="sortOrder" type="number" defaultValue={unit.sortOrder} className={inputClass} />
                </Field>
                <label className="flex items-start gap-2 self-end pb-2 text-sm">
                  <input type="checkbox" name="hidden" defaultChecked={unit.hidden} className="mt-0.5" />
                  <span>
                    <span className="font-medium">{t("catalog.hidden")}</span>
                    <span className="block text-xs text-stone-500">{t("units.hiddenHint")}</span>
                  </span>
                </label>
              </div>
              <SubmitButton size="sm">{t("common.save")}</SubmitButton>
            </ActionForm>
          </details>
        ))}
      </div>
    </div>
  );
}
