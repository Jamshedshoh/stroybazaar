import type { HelpApi } from "@stroybazaar/api-client";
import { requestListStamp } from "@stroybazaar/shared";
import { cx, LiveRefresh, PageHeader } from "@stroybazaar/ui";
import type { Metadata } from "next";
import Link from "next/link";
import { EmptyRow, FilterBar, FilterSelect, Pagination, Table, Td } from "@/components/console-ui";
import { RequestStatusBadge } from "@/components/request-ui";
import { checkRequests } from "@/lib/actions";
import { help, unwrap } from "@/lib/api";
import { getI18n } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("requests.title") };
}

const GROUPS = ["needs_answer", "waiting", "closed", "all"] as const;
type Group = (typeof GROUPS)[number];
const AUDIENCES = ["buyer", "supplier"] as const;
const SOURCES = ["telegram", "website", "app"] as const;

type Query = { group?: string; audience?: string; source?: string; page?: string };

const pick = <T extends string>(values: readonly T[], value?: string) => (values.includes(value as T) ? (value as T) : undefined);

export default async function RequestsPage({ searchParams }: { searchParams: Promise<Query> }) {
  const query = await searchParams;
  const group: Group = pick(GROUPS, query.group) ?? "needs_answer";
  const audience = pick(AUDIENCES, query.audience);
  const source = pick(SOURCES, query.source);
  const page = Math.max(1, Number(query.page) || 1);
  const [{ t, dateTime, locale }, list] = await Promise.all([
    getI18n(),
    unwrap((await help()).GET("/admin/requests", { params: { query: { group, audience, source, page, pageSize: 25 } } })),
  ]);

  const { counts } = list;
  const tabCount: Record<Group, number> = {
    needs_answer: counts.new + counts.open,
    waiting: counts.waiting,
    closed: counts.closed,
    all: counts.new + counts.open + counts.waiting + counts.closed,
  };
  const filters = { group, audience, source };
  const tabHref = (g: Group) => {
    const params = new URLSearchParams({ group: g });
    if (audience) params.set("audience", audience);
    if (source) params.set("source", source);
    return `/admin/requests?${params}`;
  };

  return (
    <>
      <PageHeader
        title={t("requests.title")}
        subtitle={t("requests.intro")}
        action={
          <LiveRefresh
            stamp={requestListStamp(list.items, { ...counts, total: list.total })}
            check={checkRequests.bind(null, { group, audience, source, page })}
            locale={locale}
            labels={{ refresh: t("requests.refresh"), updated: t("requests.refreshedAt"), failed: t("requests.refreshFailed"), outdated: t("requests.refreshOutdated") }}
          />
        }
      />
      <nav className="mb-4 flex flex-wrap gap-1 border-b border-stone-200">
        {GROUPS.map((g) => (
          <Link
            key={g}
            href={tabHref(g)}
            aria-current={g === group ? "page" : undefined}
            className={cx(
              "-mb-px border-b-2 px-3 py-2 text-sm font-medium",
              g === group ? "border-brand-500 text-stone-900" : "border-transparent text-stone-500 hover:text-stone-900",
            )}
          >
            {t(`requests.group.${g}`)} <span className="text-stone-400">{tabCount[g]}</span>
          </Link>
        ))}
      </nav>
      <FilterBar t={t}>
        <input type="hidden" name="group" value={group} />
        <FilterSelect
          label={t("requests.col.audience")}
          name="audience"
          value={audience}
          allLabel={t("common.all")}
          options={AUDIENCES.map((a) => ({ value: a, label: t(`requests.audience.${a}`) }))}
        />
        <FilterSelect
          label={t("requests.col.source")}
          name="source"
          value={source}
          allLabel={t("common.all")}
          options={SOURCES.map((s) => ({ value: s, label: t(`requests.source.${s}`) }))}
        />
      </FilterBar>
      <Table
        head={[
          t("requests.col.number"),
          t("requests.col.person"),
          t("requests.col.audience"),
          t("requests.col.topic"),
          t("requests.col.source"),
          t("field.status"),
          t("requests.col.assignee"),
          t("requests.col.lastMessage"),
        ]}
      >
        {list.items.length === 0 && <EmptyRow colSpan={8} t={t} text={t("requests.empty")} />}
        {list.items.map((r: HelpApi["AdminHelpRequestItem"]) => (
          <tr key={r.id}>
            <Td>
              <Link href={`/admin/requests/${r.id}`} className="font-medium whitespace-nowrap hover:underline">
                #{r.number}
              </Link>
            </Td>
            <Td>
              <Link href={`/admin/requests/${r.id}`} className="hover:underline">
                {r.person.name ?? t("requests.unknownPerson")}
              </Link>
              <div className="text-xs text-stone-500">
                {[r.person.phone, r.person.telegram?.username && `@${r.person.telegram.username}`].filter(Boolean).join(" · ")}
              </div>
            </Td>
            <Td>{t(`requests.audience.${r.audience}`)}</Td>
            <Td>{t(`requests.topic.${r.topic}`)}</Td>
            <Td>{t(`requests.source.${r.source}`)}</Td>
            <Td>
              <RequestStatusBadge status={r.status} t={t} />
            </Td>
            <Td className="text-stone-600">{r.assignee?.name ?? "—"}</Td>
            <Td className="whitespace-nowrap text-stone-500">{dateTime(r.lastMessageAt)}</Td>
          </tr>
        ))}
      </Table>
      <Pagination page={list.page} pageSize={list.pageSize} total={list.total} path="/admin/requests" query={filters} t={t} />
    </>
  );
}
