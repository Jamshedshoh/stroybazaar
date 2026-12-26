"use client";

import { shortId } from "@/lib/format";
import { Star } from "lucide-react";
import { useActionState, useState } from "react";
import { confirmReceipt, submitReview, type ActionState } from "@/lib/actions";
import { useI18n } from "./i18n-provider";
import { SubmitButton } from "@stroybazaar/ui";
import { Alert, Card, Field, inputClass } from "@stroybazaar/ui";

export function ConfirmReceiptForm({ orderId }: { orderId: string }) {
  const { t } = useI18n();
  const [state, action] = useActionState(confirmReceipt, {} as ActionState);
  return (
    <Card className="space-y-3 border-brand-500 p-5">
      <p className="text-sm text-stone-600">{t("orders.confirmHint")}</p>
      <form action={action}>
        <input type="hidden" name="orderId" value={orderId} />
        <SubmitButton className="w-full">{t("orders.confirmReceipt")}</SubmitButton>
      </form>
      {state.error && <Alert>{state.error}</Alert>}
    </Card>
  );
}

interface ReviewProps {
  supplierId: string;
  supplierName: string;
  orders: { id: string; createdAt: string; products: string[] }[];
}

export function ReviewForm({ supplierId, supplierName, orders }: ReviewProps) {
  const { t, date } = useI18n();
  const [orderId, setOrderId] = useState(orders.length === 1 ? orders[0]?.id : "");
  const selected = orders.find((order) => order.id === orderId);

  return (
    <Card id="review" className="scroll-mt-24 space-y-4 p-5">
      <h2 className="font-semibold">{t("orders.review.title", { supplier: supplierName })}</h2>
      <fieldset className="min-w-0 space-y-2">
        <legend className="mb-2 text-sm font-medium text-stone-700">{t("orders.review.choose")}</legend>
        <div className="max-h-64 space-y-2 overflow-y-auto">
          {orders.map((order) => (
            <label
              key={order.id}
              className="flex cursor-pointer items-start gap-3 rounded-lg border border-stone-200 p-3 text-sm has-checked:border-brand-500 has-checked:bg-amber-50"
            >
              <input
                type="radio"
                name="purchase"
                value={order.id}
                checked={order.id === orderId}
                onChange={() => setOrderId(order.id)}
                className="mt-1 accent-stone-900"
              />
              <span className="min-w-0 wrap-anywhere">
                <span className="block font-medium">{order.products.join(" · ")}</span>
                <span className="text-xs text-stone-600">
                  {t("orders.order", { id: shortId(order.id) })} · {date(order.createdAt)}
                </span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      {selected && <RatingForm key={selected.id} orderId={selected.id} supplierId={supplierId} />}
    </Card>
  );
}

function RatingForm({ orderId, supplierId }: { orderId: string; supplierId: string }) {
  const { t } = useI18n();
  const [state, action] = useActionState(submitReview, {} as ActionState);
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="orderId" value={orderId} />
      <input type="hidden" name="supplierId" value={supplierId} />
      <input type="hidden" name="rating" value={rating} />
      <fieldset>
        <legend className="text-sm font-medium text-stone-700">{t("orders.review.rating")}</legend>
        <div className="flex">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              className="flex h-11 w-11 items-center justify-center rounded-lg hover:bg-amber-50"
              key={n}
              type="button"
              onClick={() => setRating(n)}
              aria-label={`${n}/5`}
              aria-pressed={n === rating}
            >
              <Star className={`h-7 w-7 ${n <= rating ? "fill-brand-500 text-brand-700" : "text-stone-500"}`} />
            </button>
          ))}
        </div>
      </fieldset>
      <Field label={t("orders.review.comment")} hint={t("orders.review.privacy")}>
        <textarea
          name="comment"
          required
          rows={3}
          className={inputClass}
          placeholder={t("orders.review.hint")}
          value={comment}
          onChange={(event) => setComment(event.target.value)}
        />
      </Field>
      {state.error && <Alert>{state.error}</Alert>}
      <SubmitButton disabled={!rating || !comment.trim()} className="w-full">{t("orders.review.submit")}</SubmitButton>
    </form>
  );
}
