import { Card, Field, inputClass, SubmitButton } from "@stroybazaar/ui";
import Link from "next/link";
import { givePass } from "@/lib/actions";
import { payments, unwrap } from "@/lib/api";
import { getI18n } from "@/lib/i18n";
import { ActionForm } from "./action-form";
import { Unreachable } from "./payment-ui";

/** The supplier's page: what they have of the assistant, and free days to give. */
export async function SupplierPass({ supplierId }: { supplierId: string }) {
  const { t, date } = await getI18n();
  const offers = await unwrap((await payments()).GET("/admin/suppliers/{supplierId}/premium", { params: { path: { supplierId } }, signal: AbortSignal.timeout(5000) })).catch(() => null);
  const offer = offers?.find((o) => o.feature === "assistant");
  return (
    <Card className="space-y-3 p-6">
      <h2 className="font-semibold">{t("pass.title")}</h2>
      {!offer ? (
        <Unreachable t={t} />
      ) : (
        <>
          <p className="text-sm">
            {offer.state === "open"
              ? t("supplierPass.open")
              : offer.state === "trial_ready"
                ? t("pass.trialReady", { days: offer.trialDays })
                : offer.state === "none" || !offer.endsAt
                  ? t("pass.none")
                  : t(offer.hasPass ? "pass.pass" : "pass.trial", { date: date(offer.endsAt) })}
          </p>
          <ActionForm action={givePass} className="flex flex-wrap items-end gap-3">
            <input type="hidden" name="supplierId" value={supplierId} />
            <Field label={t("supplierPass.days")}>
              <input name="days" type="number" min={1} max={365} required defaultValue={30} className={`${inputClass} w-24`} />
            </Field>
            <SubmitButton variant="secondary">{t("supplierPass.give")}</SubmitButton>
          </ActionForm>
          <p className="text-xs text-stone-500">{t("supplierPass.hint")}</p>
          <Link href={`/admin/payments?supplierId=${supplierId}`} className="text-sm font-medium text-stone-700 underline-offset-2 hover:underline">
            {t("supplierPass.payments")}
          </Link>
        </>
      )}
    </Card>
  );
}
