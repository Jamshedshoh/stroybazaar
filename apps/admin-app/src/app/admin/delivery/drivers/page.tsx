import { cityName } from "@stroybazaar/shared";
import type { Metadata } from "next";
import Link from "next/link";
import { EmptyRow, FilterBar, FilterSelect, Table, Td } from "@/components/console-ui";
import { DeliveryHeader, DRIVER_STATUSES, DriverRecord, DriverStatusBadge } from "@/components/delivery-ui";
import { delivery, unwrap } from "@/lib/api";
import { getI18n } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("delivery.tab.drivers") };
}

export default async function DriversPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const query = await searchParams;
  const status = DRIVER_STATUSES.find((s) => s === query.status);
  const [{ t, text, number, locale }, drivers] = await Promise.all([
    getI18n(),
    unwrap((await delivery()).GET("/admin/drivers", { params: { query: { status } } })),
  ]);

  return (
    <>
      <DeliveryHeader current="drivers" t={t} />
      <FilterBar t={t}>
        <FilterSelect label={t("field.status")} name="status" value={status} allLabel={t("common.all")} options={DRIVER_STATUSES.map((s) => ({ value: s, label: t(`delivery.driverStatus.${s}`) }))} />
      </FilterBar>
      <Table head={[t("delivery.name"), t("delivery.phone"), t("delivery.vehicle"), t("delivery.cities"), t("delivery.record"), t("field.status")]}>
        {drivers.length === 0 && <EmptyRow colSpan={6} t={t} />}
        {drivers.map((driver) => (
          <tr key={driver.id}>
            <Td>
              <Link href={`/admin/delivery/drivers/${driver.id}`} className="font-medium text-amber-700 hover:underline">
                {driver.name}
              </Link>
            </Td>
            <Td className="whitespace-nowrap">{driver.phone}</Td>
            <Td>
              {text(driver.size.name)} · {t("delivery.kg", { kg: number(driver.capacityKg) })}
              <span className="block text-xs text-stone-500">{driver.plate}</span>
            </Td>
            <Td>{driver.cities.map((city) => cityName(city, locale)).join(", ")}</Td>
            <Td>
              <DriverRecord driver={driver} t={t} />
            </Td>
            <Td>
              <DriverStatusBadge status={driver.status} t={t} />
            </Td>
          </tr>
        ))}
      </Table>
    </>
  );
}
