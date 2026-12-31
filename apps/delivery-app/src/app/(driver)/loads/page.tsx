import { ButtonLink, Card, EmptyState, PageHeader } from "@stroybazaar/ui";
import type { Metadata } from "next";
import Link from "next/link";
import { LoadRefresh, LoadStatusBadge, LoadSummary } from "@/components/load-ui";
import { checkMyLoads } from "@/lib/actions";
import { delivery, requireDriver, stampOf, unwrap } from "@/lib/api";
import { getI18n } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("loads.title") };
}

const GROUPS = ["chosen", "waiting", "done", "not_chosen"] as const;

export default async function LoadsPage() {
  await requireDriver("/loads");
  const [i18n, loads] = await Promise.all([getI18n(), unwrap((await delivery()).GET("/my-loads"))]);
  const { t, tajikTime } = i18n;

  return (
    <>
      <PageHeader title={t("loads.title")} action={<LoadRefresh stamp={stampOf(loads)} check={checkMyLoads} i18n={i18n} />} />
      {loads.length === 0 && <EmptyState action={<ButtonLink href="/board">{t("loads.toBoard")}</ButtonLink>}>{t("loads.empty")}</EmptyState>}
      <div className="space-y-8">
        {GROUPS.map((group) => {
          const items = loads.filter((load) => load.mine === group);
          if (items.length === 0) return null;
          return (
            <section key={group} className="space-y-3">
              <h2 className="font-semibold">{t(`loads.group.${group}`)}</h2>
              {items.map((load) => {
                const card = (
                  <Card className="space-y-3 p-5">
                    <LoadSummary load={load} i18n={i18n} />
                    <div className="flex flex-wrap items-center gap-2 text-sm text-stone-600">
                      {(group === "chosen" || group === "done") && <LoadStatusBadge status={load.status} t={t} />}
                      {(group === "chosen" || group === "waiting") && (
                        <span>
                          {t("delivery.arriveAt")}: {tajikTime(load.arriveAt)}
                        </span>
                      )}
                    </div>
                  </Card>
                );
                return group === "chosen" || group === "done" ? (
                  <Link key={load.id} href={`/loads/${load.id}`} className="block rounded-xl hover:ring-2 hover:ring-brand-500">
                    {card}
                  </Link>
                ) : (
                  <div key={load.id}>{card}</div>
                );
              })}
            </section>
          );
        })}
      </div>
    </>
  );
}
