import type { Admin } from "@stroybazaar/api-client";
import { Badge, Card, PageHeader, SubmitButton } from "@stroybazaar/ui";
import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { CatalogNameInputs } from "@/components/catalog-ui";
import { FilterBar, FilterSelect } from "@/components/console-ui";
import { saveReviewText } from "@/lib/actions";
import { admin, unwrap } from "@/lib/api";
import { getI18n } from "@/lib/i18n";

const KINDS: Admin["ReviewKind"][] = ["node", "label", "value", "unit"];
const LANGUAGES = ["ru", "tj", "en"] as const;

/** Where an item is edited in full. */
const pageOf = (item: Admin["ReviewItem"]) => (item.kind === "node" ? `/admin/catalog/${item.id}` : item.kind === "unit" ? "/admin/catalog/units" : null);

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("catalog.review") };
}

export default async function ReviewPage({ searchParams }: { searchParams: Promise<{ language?: string; kind?: string }> }) {
  const query = await searchParams;
  const language = LANGUAGES.find((l) => l === query.language);
  const kind = KINDS.find((k) => k === query.kind);
  const [{ t }, items] = await Promise.all([
    getI18n(),
    unwrap((await admin()).GET("/catalog/review", { params: { query: { ...(language && { language }), ...(kind && { kind }) } } })),
  ]);

  return (
    <div className="max-w-5xl space-y-6">
      <div className="space-y-2">
        <Link href="/admin/catalog" className="text-sm text-stone-500 hover:text-stone-900 hover:underline">
          ‹ {t("catalog.title")}
        </Link>
        <PageHeader title={t("catalog.review")} subtitle={t("review.intro")} />
      </div>

      <FilterBar t={t}>
        <FilterSelect
          label={t("review.language")}
          name="language"
          value={language}
          allLabel={t("review.allLanguages")}
          options={LANGUAGES.map((l) => ({ value: l, label: l }))}
        />
        <FilterSelect
          label={t("review.kind")}
          name="kind"
          value={kind}
          allLabel={t("review.allKinds")}
          options={KINDS.map((k) => ({ value: k, label: t(`review.kind.${k}`) }))}
        />
      </FilterBar>

      {items.length === 0 ? (
        <Card className="px-6 py-10 text-center text-stone-500">{t("review.empty")}</Card>
      ) : (
        <div className="space-y-3">
          {items.map((item) => {
            const page = pageOf(item);
            return (
              <Card key={`${item.kind}:${item.labelId ?? ""}:${item.id}`} className="p-5">
                <div className="mb-3 flex flex-wrap items-center gap-2">
                  <Badge>{t(`review.kind.${item.kind}`)}</Badge>
                  <code className="text-xs text-stone-500">{item.labelId ? `${item.labelId} / ${item.id}` : item.id}</code>
                  {page && (
                    <Link href={page} className="ml-auto text-sm text-stone-500 hover:text-stone-900 hover:underline">
                      {t("review.open")}
                    </Link>
                  )}
                </div>
                <ActionForm action={saveReviewText} className="space-y-3">
                  <input type="hidden" name="kind" value={item.kind} />
                  <input type="hidden" name="id" value={item.id} />
                  {item.labelId && <input type="hidden" name="labelId" value={item.labelId} />}
                  <CatalogNameInputs name="name" label={t("field.name")} value={item.name} needsReview={item.needsReview} t={t} />
                  <SubmitButton size="sm">{t("review.save")}</SubmitButton>
                </ActionForm>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
