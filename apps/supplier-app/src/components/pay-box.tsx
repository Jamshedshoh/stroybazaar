import { Alert, SubmitButton } from "@stroybazaar/ui";
import { startPayment } from "@/lib/actions";
import { getPaymentOptions } from "@/lib/api";
import { getI18n } from "@/lib/i18n";
import { ActionForm } from "./action-form";

/** How to pay, and the button to Alif's page: for a booking, or for 30 days of the assistant when `bookingId` is left out. */
export async function PayBox({ supplierId, bookingId, amount }: { supplierId: string; bookingId?: string; amount: number }) {
  const [{ t, money }, options] = await Promise.all([getI18n(), getPaymentOptions()]);
  if (!options?.ready) return <Alert tone="warning">{t("pay.off")}</Alert>;
  return (
    <ActionForm action={startPayment} successMessage={false} keepInput className="space-y-3 rounded-lg bg-stone-50 p-4">
      <input type="hidden" name="supplierId" value={supplierId} />
      {bookingId && <input type="hidden" name="bookingId" value={bookingId} />}
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">{t("pay.how")}</legend>
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          {options.methods.map((method, i) => (
            <label key={method} className="flex items-center gap-2 text-sm">
              <input type="radio" name="method" value={method} defaultChecked={i === 0} className="accent-stone-900" />
              {t(`pay.method.${method}`)}
            </label>
          ))}
        </div>
      </fieldset>
      <SubmitButton>{t("pay.button", { amount: money(amount) })}</SubmitButton>
      <p className="text-xs text-stone-500">{t("pay.toAlif")}</p>
    </ActionForm>
  );
}
