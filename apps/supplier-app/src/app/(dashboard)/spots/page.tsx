import type { SupplierApi } from "@stroybazaar/api-client";
import { CITY_NAMES } from "@stroybazaar/shared";
import { Alert, Badge, ButtonLink, Card, EmptyState, PageHeader, SubmitButton } from "@stroybazaar/ui";
import type { Metadata } from "next";
import { ActionForm } from "@/components/action-form";
import { PayBox } from "@/components/pay-box";
import { cancelBooking } from "@/lib/actions";
import { getPaymentOptions, requireSupplier, supplierApi, unwrap } from "@/lib/api";
import { getI18n } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("spots.title") };
}

const STATE_TONES: Record<SupplierApi["BookingState"], "info" | "success" | "neutral" | "warning"> = {
  waiting: "warning",
  unpaid: "neutral",
  scheduled: "info", running: "success",
  ended: "neutral",
  cancelled: "neutral",
};

type I18n = Awaited<ReturnType<typeof getI18n>>;
const spotLabel = (spot: SupplierApi["BookingSpot"], { t, text }: I18n) =>
  spot.category ? `${t(`placement.${spot.placement}`)} · ${text(spot.category.name)}` : t(`placement.${spot.placement}`);

export default async function SpotsPage() {
  const { supplier } = await requireSupplier("/spots");
  const i18n = await getI18n();
  const { t, text, money, day, tajikTime } = i18n;
  const canBook = supplier.features.includes("spots");
  if (!canBook && !supplier.hasOpenBookings) {
    return (
      <>
        <PageHeader title={t("spots.title")} />
        <EmptyState>{t("spots.off")}</EmptyState>
      </>
    );
  }
  const client = await supplierApi();
  const [paying, spots, bookings] = await Promise.all([getPaymentOptions(), canBook ? unwrap(client.GET("/spots")) : [], unwrap(client.GET("/bookings"))]);

  return (
    <>
      <PageHeader title={t("spots.title")} subtitle={paying && !paying.adsOn ? `${t("spots.intro")} ${t("spots.launch")}` : t("spots.intro")} />
      {!canBook && (
        <div className="mb-4">
          <Alert tone="warning">{t("spots.offOpen")}</Alert>
        </div>
      )}
      {canBook && (
        <section className="mb-8 space-y-3">
          <h2 className="text-lg font-semibold">{t("spots.book")}</h2>
          <div className="grid gap-4 md:grid-cols-2">
            {spots.map((spot) => (
              <Card key={spot.id} className="flex flex-col gap-2 p-5">
                <h3 className="font-semibold">{spotLabel(spot, i18n)}</h3>
                <p className="text-sm text-stone-600">{t(`spots.rule.${spot.placement}`)}</p>
                <p className="text-sm">{t("spots.prices", { day: money(spot.priceDay), week: money(spot.priceWeek), month: money(spot.priceMonth) })}</p>
                <p className="text-sm text-stone-600">
                  {t("spots.placesPerCity", { places: spot.places })}
                  {" · "}
                  {spot.next30.full || spot.next30.partly ? t("spots.busy", { full: spot.next30.full, partly: spot.next30.partly }) : t("spots.allFree")}
                </p>
                <div className="mt-auto pt-2">
                  <ButtonLink href={`/spots/${spot.id}/book`} size="sm">
                    {t("spots.bookThis")}
                  </ButtonLink>
                </div>
              </Card>
            ))}
          </div>
        </section>
      )}
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">{t("spots.mine")}</h2>
        {bookings.length === 0 && <EmptyState>{t("spots.empty")}</EmptyState>}
        {bookings.map((b) => (
          <Card key={b.id} id={b.id} className="scroll-mt-4 space-y-2 p-5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="font-semibold">{spotLabel(b.spot, i18n)}</h3>
                <p className="text-sm text-stone-600">
                  {t("spots.shows", { what: b.shows ? (b.shows.kind === "campaign" ? text(b.shows.title) : text(b.shows.name)) : t("spots.showsGone") })}
                  {" · "}
                  {t("spots.dates", { from: day(b.startsOn), to: day(b.endsOn) })}
                  {" · "}
                  {b.cities.map((c) => text(CITY_NAMES[c])).join(", ")}
                </p>
              </div>
              <Badge tone={STATE_TONES[b.state]}>{t(`bookingState.${b.state}`)}</Badge>
            </div>
            <p className="text-sm">{b.payBy ? t("spots.price", { price: money(b.price) }) : t("spots.free", { price: money(b.price) })}</p>
            {b.state === "waiting" && (
              <>
                <p className="text-sm font-medium text-amber-800">{t("pay.by", { time: tajikTime(b.payBy!) })}</p>
                <PayBox supplierId={supplier.id} bookingId={b.id} amount={b.price} />
              </>
            )}
            {(b.state === "running" || b.state === "ended") && (
              <p className="text-sm text-stone-700">{t("spots.results", { views: b.results.views, clicks: b.results.clicks, orders: b.results.orders })}</p>
            )}
            {b.cancelReason && <p className="text-sm text-red-800">{t("spots.cancelledByTeam", { reason: b.cancelReason })}</p>}
            {(b.state === "scheduled" || b.state === "waiting") && (
              <ActionForm action={cancelBooking} successMessage={false}>
                <input type="hidden" name="supplierId" value={supplier.id} />
                <input type="hidden" name="bookingId" value={b.id} />
                <SubmitButton size="sm" variant="secondary">
                  {t("spots.cancel")}
                </SubmitButton>
              </ActionForm>
            )}
          </Card>
        ))}
      </section>
    </>
  );
}
