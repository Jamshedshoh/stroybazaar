import type { Api } from "@stroybazaar/api-client";
import { Alert, Card, Field, inputClass, SubmitButton } from "@stroybazaar/ui";
import { acceptPrice, cancelOrder, declinePrice } from "@/lib/actions";
import { getI18n } from "@/lib/i18n";
import { ActionForm } from "./action-form";

/** The final price of an order whose delivery the buyer pays for: accepting it, saying no, or cancelling. Each answer sends the price that was shown. */
export async function PriceAnswer({ order }: { order: Api["Order"] }) {
  const { t, money } = await getI18n();
  const { delivery } = order;
  if (!delivery || order.status === "cancelled") return null;
  const canAnswer = delivery.price !== null && (delivery.state === "waiting_buyer" || delivery.state === "declined");
  const ids = (
    <>
      <input type="hidden" name="orderId" value={order.id} />
      <input type="hidden" name="price" value={delivery.price ?? ""} />
    </>
  );
  return (
    <Card className={`space-y-4 p-5 text-sm ${delivery.state === "waiting_buyer" ? "border-brand-500" : ""}`}>
      <p className="font-medium">{t(`price.state.${delivery.state}`)}</p>
      {delivery.state === "needs_price" && delivery.overdue && <Alert tone="warning">{t("price.overdue")}</Alert>}
      {delivery.price !== null && (
        <dl className="space-y-1">
          <div className="flex justify-between gap-3">
            <dt>{t("price.products")}</dt>
            <dd>{money(order.total)}</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt>{t("price.delivery")}</dt>
            <dd>{money(delivery.price)}</dd>
          </div>
          <div className="flex justify-between gap-3 text-lg font-semibold">
            <dt>{t("price.final")}</dt>
            <dd>{money(order.finalTotal)}</dd>
          </div>
        </dl>
      )}
      {canAnswer && (
        <ActionForm action={acceptPrice} className="space-y-3">
          {ids}
          <SubmitButton className="w-full">{t("price.accept", { total: money(order.finalTotal) })}</SubmitButton>
        </ActionForm>
      )}
      {delivery.state === "waiting_buyer" && (
        <details>
          <summary className="cursor-pointer font-medium">{t("price.decline")}</summary>
          <ActionForm action={declinePrice} className="mt-3 space-y-3">
            {ids}
            <Field label={t("price.declineNote")}>
              <textarea name="note" rows={2} maxLength={500} className={inputClass} />
            </Field>
            <SubmitButton size="sm" variant="secondary">
              {t("price.declineSend")}
            </SubmitButton>
          </ActionForm>
        </details>
      )}
      {order.canCancel && (
        <details>
          <summary className="cursor-pointer font-medium">{t("cancel.open")}</summary>
          <ActionForm action={cancelOrder} className="mt-3 space-y-3">
            {ids}
            <p className="text-stone-600">{t("cancel.hint")}</p>
            <Field label={t("cancel.reason")}>
              <input name="reason" maxLength={500} className={inputClass} />
            </Field>
            <SubmitButton size="sm" variant="secondary">
              {t("cancel.open")}
            </SubmitButton>
          </ActionForm>
        </details>
      )}
    </Card>
  );
}
