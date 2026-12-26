import { tajikToday } from "@stroybazaar/shared";
import { Card, EmptyState, PageHeader } from "@stroybazaar/ui";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BookingForm } from "@/components/booking-form";
import { requireSupplier, supplierApi, unwrap } from "@/lib/api";
import { getI18n } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("spots.book") };
}

export default async function BookSpotPage({ params }: { params: Promise<{ spotId: string }> }) {
  const { spotId } = await params;
  const { supplier } = await requireSupplier(`/spots/${spotId}/book`);
  const { t, text, money } = await getI18n();
  if (!supplier.features.includes("spots")) {
    return (
      <>
        <PageHeader title={t("spots.book")} />
        <EmptyState>{t("spots.off")}</EmptyState>
      </>
    );
  }
  const spot = (await unwrap((await supplierApi()).GET("/spots"))).find((s) => s.id === spotId);
  if (!spot) notFound();
  const label = spot.category ? `${t(`placement.${spot.placement}`)} · ${text(spot.category.name)}` : t(`placement.${spot.placement}`);
  return (
    <>
      <PageHeader title={label} subtitle={t("spots.prices", { day: money(spot.priceDay), week: money(spot.priceWeek), month: money(spot.priceMonth) })} />
      <Card className="p-5">
        <BookingForm spot={spot} supplierId={supplier.id} cities={supplier.cities} today={tajikToday()} />
      </Card>
    </>
  );
}
