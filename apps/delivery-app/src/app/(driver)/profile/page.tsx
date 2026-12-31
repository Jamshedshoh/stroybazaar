import { Badge, Card, PageHeader } from "@stroybazaar/ui";
import type { Metadata } from "next";
import { DriverForm } from "@/components/driver-form";
import { DriverState } from "@/components/load-ui";
import { PasswordSettings } from "@/components/password-settings";
import { delivery, requireDriver, unwrap } from "@/lib/api";
import { getI18n } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("profile.title") };
}

const TONES = { pending: "warning", approved: "success", rejected: "danger", suspended: "danger" } as const;

export default async function ProfilePage() {
  const driver = await requireDriver("/profile");
  const client = await delivery();
  const [{ t, date }, sizes, ratings] = await Promise.all([getI18n(), unwrap(client.GET("/sizes")), unwrap(client.GET("/my-ratings"))]);

  return (
    <div className="space-y-6">
      <PageHeader title={t("profile.title")} action={<Badge tone={TONES[driver.status]}>{t(`driverStatus.${driver.status}`)}</Badge>} />
      {/* The form to correct the details is right below, so a rejected driver needs only the reason here. */}
      {driver.status === "rejected" && driver.statusReason && <p className="text-sm">{t("state.reason", { reason: driver.statusReason })}</p>}
      {driver.status === "suspended" ? (
        <DriverState driver={driver} t={t} />
      ) : (
        <Card className="space-y-4 p-5">
          <h2 className="font-semibold">{t("profile.details")}</h2>
          <DriverForm driver={driver} sizes={sizes} />
        </Card>
      )}
      <Card className="space-y-3 p-5">
        <h2 className="font-semibold">
          {t("profile.ratings")}
          {ratings.average !== null && ` · ${t("delivery.rating", { rating: ratings.average, count: ratings.count })}`}
        </h2>
        {ratings.count === 0 && <p className="text-sm text-stone-600">{t("profile.noRatings")}</p>}
        <ul className="divide-y divide-stone-100 text-sm">
          {ratings.ratings.map((rating, i) => (
            <li key={i} className="py-2">
              <span className="font-medium">{rating.stars} ★</span> · {t(`profile.by.${rating.by}`)} · {date(rating.createdAt)}
              {rating.comment && <p className="break-words text-stone-600">{rating.comment}</p>}
            </li>
          ))}
        </ul>
      </Card>
      <PasswordSettings />
    </div>
  );
}
