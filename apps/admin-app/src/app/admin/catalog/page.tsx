import { buttonClass, Card, Field, inputClass, PageHeader, SubmitButton } from "@stroybazaar/ui";
import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { CatalogNameInputs, NodeTable } from "@/components/catalog-ui";
import { createNode } from "@/lib/actions";
import { admin, unwrap } from "@/lib/api";
import { libraryImages } from "@/lib/catalog";
import { getI18n } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("catalog.title") };
}

export default async function CatalogPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const q = (await searchParams).q?.trim() || undefined;
  const client = await admin();
  const [i18n, nodes, library] = await Promise.all([
    getI18n(),
    unwrap(client.GET("/catalog/nodes", { params: { query: q ? { search: q } : {} } })),
    libraryImages(),
  ]);
  const { t } = i18n;

  return (
    <div className="max-w-5xl space-y-6">
      <PageHeader
        title={t("catalog.title")}
        subtitle={t("catalog.intro")}
        action={
          <div className="flex gap-2">
            <Link href="/admin/catalog/review" className={buttonClass("secondary", "sm")}>
              {t("catalog.review")}
            </Link>
            <Link href="/admin/catalog/units" className={buttonClass("secondary", "sm")}>
              {t("catalog.units")}
            </Link>
          </div>
        }
      />

      <form className="flex flex-wrap items-end gap-3">
        <Field label={t("catalog.search")}>
          <input name="q" defaultValue={q} placeholder={t("catalog.searchHint")} className={`${inputClass} w-80`} />
        </Field>
        <button className={buttonClass("secondary")}>{t("common.filter")}</button>
        {q && (
          <Link href="/admin/catalog" className={buttonClass("ghost")}>
            {t("catalog.clearSearch")}
          </Link>
        )}
      </form>

      <NodeTable nodes={nodes} paths={q ? nodes.map((n) => n.path) : undefined} i18n={i18n} imageUrl={library.urlOf} />

      {!q && (
        <Card className="p-6">
          <h2 className="mb-4 font-semibold">{t("catalog.addDepartment")}</h2>
          <ActionForm action={createNode} className="space-y-4">
            <input type="hidden" name="level" value="department" />
            <Field label={t("field.slug")} hint={t("catalog.keyHint")}>
              <input name="id" required pattern="[a-z0-9]+(-[a-z0-9]+)*" className={inputClass} />
            </Field>
            <CatalogNameInputs name="name" label={t("field.name")} t={t} />
            <SubmitButton>{t("common.create")}</SubmitButton>
          </ActionForm>
        </Card>
      )}
    </div>
  );
}
