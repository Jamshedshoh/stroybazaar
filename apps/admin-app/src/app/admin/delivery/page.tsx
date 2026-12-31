import { cityName, isCity, CITIES } from "@stroybazaar/shared";
import type { Metadata } from "next";
import Link from "next/link";
import { EmptyRow, FilterBar, FilterSelect, Table, Td } from "@/components/console-ui";
import { DeliveryHeader, LOAD_STATUSES, LoadStatusBadge } from "@/components/delivery-ui";
import { delivery, unwrap } from "@/lib/api";
import { shortId } from "@/lib/format";
import { getI18n } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("delivery.title") };
}

export default async function LoadsPage({ searchParams }: { searchParams: Promise<{ status?: string; city?: string }> }) {
  const query = await searchParams;
  const status = LOAD_STATUSES.find((s) => s === query.status);
  const city = isCity(query.city) ? query.city : undefined;
  const [{ t, text, money, number, tajikTime, locale }, loads] = await Promise.all([
    getI18n(),
    unwrap((await delivery()).GET("/admin/loads", { params: { query: { status, city } } })),
  ]);

  return (
    <>
      <DeliveryHeader current="loads" t={t} />
      <FilterBar t={t}>
        <FilterSelect label={t("field.status")} name="status" value={status} allLabel={t("common.all")} options={LOAD_STATUSES.map((s) => ({ value: s, label: t(`delivery.status.${s}`) }))} />
        <FilterSelect label={t("field.city")} name="city" value={city} allLabel={t("common.all")} options={CITIES.map((c) => ({ value: c, label: cityName(c, locale) }))} />
      </FilterBar>
      <Table head={[t("field.order"), t("field.supplier"), t("delivery.route"), t("delivery.vehicle"), t("delivery.readyAt"), t("delivery.driver"), t("delivery.price"), t("field.status")]}>
        {loads.length === 0 && <EmptyRow colSpan={8} t={t} />}
        {loads.map((load) => (
          <tr key={load.id}>
            <Td className="font-mono text-xs">
              <Link href={`/admin/delivery/loads/${load.id}`} className="font-medium text-amber-700 hover:underline">
                #{shortId(load.orderId)}
              </Link>
            </Td>
            <Td>{load.supplierName}</Td>
            <Td>
              {cityName(load.city, locale)}: {load.pickupArea} → {load.dropoffArea}
            </Td>
            <Td>
              {text(load.size.name)} · {t("delivery.kg", { kg: number(load.weightKg) })}
            </Td>
            <Td className="whitespace-nowrap">{tajikTime(load.readyAt)}</Td>
            <Td>{load.driver?.name ?? "—"}</Td>
            <Td className="font-medium whitespace-nowrap">{money(load.price)}</Td>
            <Td>
              <LoadStatusBadge status={load.status} t={t} />
            </Td>
          </tr>
        ))}
      </Table>
    </>
  );
}
