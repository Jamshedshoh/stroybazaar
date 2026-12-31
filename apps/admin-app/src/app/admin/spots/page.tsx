import type { Admin } from "@stroybazaar/api-client";
import { addDays, CITIES, CITY_NAMES, isCity, tajikToday } from "@stroybazaar/shared";
import { Badge, buttonClass, Card, cx, EmptyState, Field, inputClass, PageHeader, SubmitButton } from "@stroybazaar/ui";
import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { EditSpotForm, NewSpotForm } from "@/components/spot-form";
import { cancelBooking } from "@/lib/actions";
import { admin, unwrap } from "@/lib/api";
import { getI18n } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("spots.title") };
}

type Query = { tab?: string; city?: string; from?: string; cell?: string };
type I18n = Awaited<ReturnType<typeof getI18n>>;

const DAYS = 30;
const STATE_TONES = { waiting: "warning", unpaid: "neutral", scheduled: "info", running: "success", ended: "neutral", cancelled: "neutral" } as const;
const isDay = (value: string | undefined): value is string => !!value && /^\d{4}-\d{2}-\d{2}$/.test(value);

function spotLabel(spot: Admin["Spot"], { t, text }: I18n) {
  return spot.category ? `${t(`placement.${spot.placement}`)} · ${text(spot.category.name)}` : t(`placement.${spot.placement}`);
}

function Tabs({ setup, t }: { setup: boolean; t: I18n["t"] }) {
  return (
    <nav className="mb-6 flex gap-1 border-b border-stone-200">
      {[
        { href: "/admin/spots", label: t("spots.timeline"), active: !setup },
        { href: "/admin/spots?tab=setup", label: t("spots.setup"), active: setup },
      ].map((tab) => (
        <Link
          key={tab.href}
          href={tab.href}
          aria-current={tab.active ? "page" : undefined}
          className={cx(
            "-mb-px border-b-2 px-3 py-2 text-sm font-medium",
            tab.active ? "border-brand-500 text-stone-900" : "border-transparent text-stone-500 hover:text-stone-900",
          )}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}

const CELL_TONES = { free: "bg-stone-50 text-stone-400", partly: "bg-amber-100 text-amber-900", full: "bg-red-100 text-red-900" } as const;
const busyness = (taken: number, places: number) => (taken === 0 ? "free" : taken >= places ? "full" : "partly");

async function Timeline({ query, i18n }: { query: Query; i18n: I18n }) {
  const { t, text, money, day } = i18n;
  const city = isCity(query.city) ? query.city : "dushanbe";
  const from = isDay(query.from) ? query.from : tajikToday();
  const client = await admin();
  const timeline = await unwrap(client.GET("/spots/timeline", { params: { query: { city, from, days: DAYS } } }));
  const [cellSpotId, cellDay] = (query.cell ?? "").split(":");
  const cellSpot = timeline.rows.find((r) => r.spot.id === cellSpotId)?.spot;
  const cell = cellSpot && isDay(cellDay) ? await unwrap(client.GET("/spots/{spotId}/bookings", { params: { path: { spotId: cellSpot.id }, query: { city, day: cellDay } } })) : null;
  const href = (changes: Partial<Query>) => `/admin/spots?${new URLSearchParams({ city, from, ...changes })}`;

  if (timeline.rows.length === 0) {
    return (
      <EmptyState action={<Link href="/admin/spots?tab=setup" className={buttonClass("secondary")}>{t("spots.setup")}</Link>}>{t("spots.none")}</EmptyState>
    );
  }
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <form className="flex items-end gap-2">
          <input type="hidden" name="from" value={from} />
          <Field label={t("spots.city")}>
            <select name="city" defaultValue={city} className={inputClass}>
              {CITIES.map((c) => (
                <option key={c} value={c}>
                  {text(CITY_NAMES[c])}
                </option>
              ))}
            </select>
          </Field>
          <button className={buttonClass("secondary")}>{t("spots.show")}</button>
        </form>
        <div className="flex items-center gap-2 text-sm">
          <Link href={href({ from: addDays(from, -DAYS) })} className={buttonClass("secondary", "sm")}>
            ‹ {t("spots.earlier")}
          </Link>
          <span className="text-stone-600">{t("spots.dates", { from: day(from), to: day(timeline.days.at(-1) ?? from) })}</span>
          <Link href={href({ from: addDays(from, DAYS) })} className={buttonClass("secondary", "sm")}>
            {t("spots.later")} ›
          </Link>
        </div>
      </div>
      <div className="flex gap-4 text-xs text-stone-600">
        {(["free", "partly", "full"] as const).map((k) => (
          <span key={k} className="flex items-center gap-1">
            <span className={cx("inline-block h-3 w-3 rounded-sm border border-stone-200", CELL_TONES[k])} />
            {t(`spots.legend.${k}`)}
          </span>
        ))}
      </div>
      <div className="overflow-x-auto rounded-xl border border-stone-200 bg-white">
        <table className="text-xs">
          <thead>
            <tr className="border-b border-stone-200 text-stone-500">
              <th className="sticky left-0 min-w-56 bg-white px-3 py-2 text-left font-medium">{t("spots.spot")}</th>
              {timeline.days.map((d) => (
                <th key={d} title={day(d)} className="px-1 py-2 text-center font-medium">
                  {Number(d.slice(8))}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {timeline.rows.map(({ spot, taken }) => (
              <tr key={spot.id} className={cx("border-b border-stone-100 last:border-0", !spot.active && "opacity-50")}>
                <th className="sticky left-0 bg-white px-3 py-2 text-left font-normal">
                  <span className="font-medium text-stone-900">{spotLabel(spot, i18n)}</span>
                  <span className="block text-stone-500">
                    {t("spots.placesPerCity", { places: spot.places })}
                    {!spot.active && ` · ${t("spots.off")}`}
                  </span>
                </th>
                {taken.map((n, i) => {
                  const d = timeline.days[i]!;
                  const selected = cellSpot?.id === spot.id && cellDay === d;
                  return (
                    <td key={d} className="p-0.5">
                      <Link
                        href={href({ cell: `${spot.id}:${d}` })}
                        title={`${day(d)}: ${n}/${spot.places}`}
                        className={cx("block min-w-9 rounded px-1 py-1.5 text-center tabular-nums", CELL_TONES[busyness(n, spot.places)], selected && "ring-2 ring-stone-900")}
                      >
                        {n}/{spot.places}
                      </Link>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {cellSpot && cell && isDay(cellDay) && (
        <Card className="space-y-3 p-5">
          <h2 className="font-semibold">{t("spots.cellTitle", { spot: spotLabel(cellSpot, i18n), day: day(cellDay), city: text(CITY_NAMES[city]) })}</h2>
          {cell.length === 0 && <p className="text-sm text-stone-600">{t("spots.cellEmpty")}</p>}
          <ul className="divide-y divide-stone-100">
            {cell.map((b) => (
              <li key={b.id} className="space-y-2 py-3 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-start justify-between gap-2 text-sm">
                  <div>
                    <Link href={`/admin/suppliers/${b.supplier.id}`} className="font-medium underline-offset-2 hover:underline">
                      {b.supplier.name}
                    </Link>
                    <p className="text-stone-600">
                      {t("spots.shows", { what: b.shows ? (b.shows.kind === "campaign" ? text(b.shows.title) : text(b.shows.name)) : t("spots.showsGone") })}
                      {" · "}
                      {t("spots.dates", { from: day(b.startsOn), to: day(b.endsOn) })}
                      {" · "}
                      {b.cities.map((c) => text(CITY_NAMES[c])).join(", ")}
                      {" · "}
                      {t("spots.price", { price: money(b.price) })}
                    </p>
                  </div>
                  <Badge tone={STATE_TONES[b.state]}>{t(`bookingState.${b.state}`)}</Badge>
                </div>
                {(b.state === "waiting" || b.state === "scheduled" || b.state === "running") && (
                  <ActionForm action={cancelBooking} className="flex flex-wrap items-start gap-2">
                    <input type="hidden" name="bookingId" value={b.id} />
                    <textarea
                      name="reason"
                      required
                      maxLength={500}
                      rows={1}
                      placeholder={t("spots.cancelReason")}
                      aria-label={t("spots.cancelReason")}
                      className={`${inputClass} min-w-64 flex-1`}
                    />
                    <SubmitButton size="sm" variant="danger">
                      {t("spots.cancel")}
                    </SubmitButton>
                    {b.refundIfCancelled > 0 && <p className="w-full text-sm text-amber-800">{t("spots.refundIfCancelled", { amount: money(b.refundIfCancelled) })}</p>}
                  </ActionForm>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}

async function Setup({ i18n }: { i18n: I18n }) {
  const { t, text } = i18n;
  const client = await admin();
  const [spots, nodes] = await Promise.all([unwrap(client.GET("/spots")), unwrap(client.GET("/catalog/nodes", { params: { query: {} } }))]);
  const categories = nodes.filter((n) => n.level === "category").map((n) => ({ id: n.id, name: text(n.name) }));
  return (
    <div className="space-y-4">
      <Card className="space-y-3 p-5">
        <h2 className="font-semibold">{t("spots.new")}</h2>
        <NewSpotForm categories={categories} />
      </Card>
      {spots.map((spot) => (
        <Card key={spot.id} className="space-y-3 p-5">
          <div className="flex items-center gap-2">
            <h2 className="font-semibold">{spotLabel(spot, i18n)}</h2>
            {!spot.active && <Badge>{t("spots.off")}</Badge>}
          </div>
          <EditSpotForm spot={spot} />
        </Card>
      ))}
    </div>
  );
}

export default async function SpotsPage({ searchParams }: { searchParams: Promise<Query> }) {
  const query = await searchParams;
  const setup = query.tab === "setup";
  const i18n = await getI18n();
  return (
    <>
      <PageHeader title={i18n.t("spots.title")} subtitle={i18n.t("spots.intro")} />
      <Tabs setup={setup} t={i18n.t} />
      {setup ? <Setup i18n={i18n} /> : <Timeline query={query} i18n={i18n} />}
    </>
  );
}
