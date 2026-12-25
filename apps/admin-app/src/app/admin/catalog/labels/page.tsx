import { Badge, buttonClass, Card, Field, inputClass, PageHeader, SubmitButton } from "@stroybazaar/ui";
import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { CatalogNameInputs } from "@/components/catalog-ui";
import { EmptyRow, Table, Td } from "@/components/console-ui";
import { LabelFields } from "@/components/label-fields";
import { createLabel } from "@/lib/actions";
import { admin, unwrap } from "@/lib/api";
import { getI18n } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("catalog.tab.labels") };
}

export default async function LabelsPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const q = (await searchParams).q?.trim() || undefined;
  const [{ t, text }, labels] = await Promise.all([
    getI18n(),
    unwrap((await admin()).GET("/catalog/labels", { params: { query: q ? { search: q } : {} } })),
  ]);

  return (
    <div className="max-w-5xl space-y-6">
      <PageHeader title={t("catalog.tab.labels")} subtitle={t("labels.intro")} />

      <form className="flex flex-wrap items-end gap-3">
        <Field label={t("labels.search")}>
          <input name="q" defaultValue={q} placeholder={t("catalog.searchHint")} className={`${inputClass} w-80`} />
        </Field>
        <button className={buttonClass("secondary")}>{t("common.filter")}</button>
        {q && (
          <Link href="/admin/catalog/labels" className={buttonClass("ghost")}>
            {t("catalog.clearSearch")}
          </Link>
        )}
      </form>

      <Table head={[t("field.name"), t("labels.family"), t("labels.fieldType"), t("labels.values"), t("labels.subgroups"), ""]}>
        {labels.length === 0 && <EmptyRow colSpan={6} t={t} />}
        {labels.map((label) => (
          <tr key={label.id}>
            <Td>
              <Link href={`/admin/catalog/labels/${label.id}`} className="font-medium hover:underline">
                {text(label.name)}
              </Link>
              <code className="ml-2 text-xs text-stone-500">{label.id}</code>
            </Td>
            <Td className="whitespace-nowrap">{label.family}</Td>
            <Td className="whitespace-nowrap text-stone-600">
              {t(`fieldType.${label.fieldType}`)}
              {label.unit && `, ${label.unit}`}
            </Td>
            <Td className="tabular-nums">{label.valueCount}</Td>
            <Td className="tabular-nums">{label.subgroupCount}</Td>
            <Td>
              <span className="flex flex-wrap gap-1">
                {label.allowSuggestions && <Badge tone="info">{t("labels.suggestionsOn")}</Badge>}
                {label.needsReview.length > 0 && <Badge tone="warning">{t("catalog.flag.review", { languages: label.needsReview.join(", ") })}</Badge>}
              </span>
            </Td>
          </tr>
        ))}
      </Table>

      <Card className="p-6">
        <h2 className="mb-4 font-semibold">{t("labels.new")}</h2>
        <ActionForm action={createLabel} className="space-y-4">
          <Field label={t("field.slug")} hint={t("catalog.keyHint")}>
            <input name="id" required pattern="[a-z0-9]+(-[a-z0-9]+)*" className={inputClass} />
          </Field>
          <CatalogNameInputs name="name" label={t("field.name")} t={t} />
          <LabelFields t={t} />
          <SubmitButton>{t("common.create")}</SubmitButton>
        </ActionForm>
      </Card>
    </div>
  );
}
