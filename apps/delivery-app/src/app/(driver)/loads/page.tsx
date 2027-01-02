import { Card, EmptyState, PageHeader } from "@stroybazaar/ui";
import type { Metadata } from "next";
import Link from "next/link";
import { LoadRefresh, LoadStatusBadge, LoadSummary } from "@/components/load-ui";
import { checkMyLoads } from "@/lib/actions";
import { delivery, requireViewer, stampOf, unwrap } from "@/lib/api";
import { getI18n } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("loads.title") };
}

/** Loads from the load board of before: the ones still to bring, and the past ones. */
export default async function LoadsPage() {
  await requireViewer("/loads");
  const [i18n, loads] = await Promise.all([getI18n(), unwrap((await delivery()).GET("/my-loads"))]);
  const { t } = i18n;

  return (
    <>
      <PageHeader title={t("loads.title")} action={<LoadRefresh stamp={stampOf(loads)} check={checkMyLoads} i18n={i18n} />} />
      {loads.length === 0 && <EmptyState>{t("loads.empty")}</EmptyState>}
      <div className="space-y-8">
        {(["running", "done"] as const).map((group) => {
          const items = loads.filter((load) => load.done === (group === "done"));
          if (items.length === 0) return null;
          return (
            <section key={group} className="space-y-3">
              <h2 className="font-semibold">{t(`loads.group.${group}`)}</h2>
              {items.map((load) => (
                <Link key={load.id} href={`/loads/${load.id}`} className="block rounded-xl hover:ring-2 hover:ring-brand-500">
                  <Card className="space-y-3 p-5">
                    <LoadSummary load={load} i18n={i18n} />
                    <LoadStatusBadge status={load.status} t={t} />
                  </Card>
                </Link>
              ))}
            </section>
          );
        })}
      </div>
    </>
  );
}
