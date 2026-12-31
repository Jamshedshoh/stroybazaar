"use client";

import type { SupplierApi } from "@stroybazaar/api-client";
import { addDays, calendarMonths, CITY_NAMES } from "@stroybazaar/shared";
import { cx, Field, inputClass, SubmitButton } from "@stroybazaar/ui";
import { useEffect, useMemo, useState } from "react";
import { createBooking, spotAvailability, spotChoices } from "@/lib/actions";
import { ActionForm } from "./action-form";
import { useI18n } from "./i18n-provider";

type Unit = SupplierApi["BookingUnit"];
const UNITS: Unit[] = ["day", "week", "month"];
const UNIT_DAYS: Record<Unit, number> = { day: 1, week: 7, month: 30 };
const MAX_DAYS = 90;
const CALENDAR_DAYS = 90;
const DAY_TONES = { free: "bg-stone-50 text-stone-500", partly: "bg-amber-100 text-amber-900", full: "bg-red-100 text-red-900", mine: "bg-sky-100 text-sky-900" } as const;

function tone(d: SupplierApi["SpotDay"] | undefined): keyof typeof DAY_TONES {
  if (!d) return "free";
  if (d.mine) return "mine";
  return d.taken === 0 ? "free" : d.taken >= d.places ? "full" : "partly";
}

/**
 * Booking a spot: cities (all of the supplier's, to start), what it shows (refreshed for the dates), how long
 * from a start date with a 90-day calendar of the fullest ticked city, and a summary.
 * `adsOn`: whether it has to be paid for; null when payment-api can't say.
 */
export function BookingForm({ spot, supplierId, cities, today, adsOn }: { spot: SupplierApi["SupplierSpot"]; supplierId: string; cities: SupplierApi["City"][]; today: string; adsOn: boolean | null }) {
  const { t, text, money, day, month, weekdays } = useI18n();
  const tomorrow = addDays(today, 1);
  const [ticked, setTicked] = useState<SupplierApi["City"][]>(cities);
  const [unit, setUnit] = useState<Unit>("week");
  const [count, setCount] = useState(1);
  const [startsOn, setStartsOn] = useState(tomorrow);
  const [shows, setShows] = useState("");
  const [days, setDays] = useState<SupplierApi["SpotDay"][]>([]);
  const [choices, setChoices] = useState<SupplierApi["SpotChoices"] | null>(null);

  const maxCount = Math.floor(MAX_DAYS / UNIT_DAYS[unit]);
  const units = Number.isFinite(count) && count >= 1 ? Math.min(Math.floor(count), maxCount) : 1;
  const length = UNIT_DAYS[unit] * units;
  const endsOn = addDays(startsOn, length - 1);
  const summary = adsOn === false ? "spots.freeSummary" : "spots.paySummary";
  const unitPrice = unit === "day" ? spot.priceDay : unit === "week" ? spot.priceWeek : spot.priceMonth;

  useEffect(() => {
    let live = true;
    spotAvailability(spot.id, ticked, tomorrow, addDays(today, CALENDAR_DAYS))
      .then((d) => live && setDays(d))
      .catch(() => live && setDays([]));
    return () => {
      live = false;
    };
  }, [spot.id, ticked, today, tomorrow]);

  useEffect(() => {
    let live = true;
    spotChoices(spot.id, startsOn, endsOn)
      .then((c) => {
        if (!live) return;
        setChoices(c);
        const options = [...c.campaigns.map((x) => `campaign:${x.id}`), ...c.products.map((x) => `product:${x.id}`)];
        setShows((current) => (options.includes(current) ? current : (options[0] ?? "")));
      })
      .catch(() => live && setChoices(null));
    return () => {
      live = false;
    };
  }, [spot.id, startsOn, endsOn]);

  const byDay = useMemo(() => new Map(days.map((d) => [d.day, d])), [days]);
  const options = choices ? [...choices.campaigns.map((c) => ({ value: `campaign:${c.id}`, label: text(c.title) })), ...choices.products.map((p) => ({ value: `product:${p.id}`, label: text(p.name) }))] : [];
  const months = useMemo(() => calendarMonths(tomorrow, CALENDAR_DAYS), [tomorrow]);

  return (
    <ActionForm action={createBooking} className="space-y-6">
      <input type="hidden" name="supplierId" value={supplierId} />
      <input type="hidden" name="spotId" value={spot.id} />

      <fieldset className="space-y-2">
        <legend className="font-medium">{t("spots.step.cities")}</legend>
        <div className="flex flex-wrap gap-4">
          {cities.map((c) => (
            <label key={c} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                name="city"
                value={c}
                checked={ticked.includes(c)}
                onChange={(e) => setTicked((now) => (e.target.checked ? cities.filter((x) => x === c || now.includes(x)) : now.filter((x) => x !== c)))}
                className="accent-stone-900"
              />
              {text(CITY_NAMES[c])}
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="space-y-2">
        <legend className="font-medium">{t("spots.step.shows")}</legend>
        <p className="text-sm text-stone-600">{t(`spots.rule.${spot.placement}`)}</p>
        {choices && options.length === 0 ? (
          <p className="text-sm text-amber-800">{t("spots.noChoices")}</p>
        ) : (
          <select name="shows" value={shows} onChange={(e) => setShows(e.target.value)} className={`${inputClass} max-w-md`}>
            {options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        )}
      </fieldset>

      <fieldset className="space-y-3">
        <legend className="font-medium">{t("spots.step.when")}</legend>
        <div className="flex flex-wrap items-end gap-3">
          <Field label={t("spots.unit")}>
            <select
              name="unit"
              value={unit}
              onChange={(e) => {
                const next = e.target.value as Unit;
                setUnit(next);
                setCount((n) => Math.min(n, Math.floor(MAX_DAYS / UNIT_DAYS[next])));
              }}
              className={inputClass}
            >
              {UNITS.map((u) => (
                <option key={u} value={u}>
                  {t(`spots.unit.${u}`)}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t("spots.count")}>
            <input name="count" type="number" min={1} max={maxCount} required value={count} onChange={(e) => setCount(Number(e.target.value))} className={`${inputClass} w-24`} />
          </Field>
          <Field label={t("spots.startsOn")}>
            <input name="startsOn" type="date" min={tomorrow} max={addDays(today, 90)} required value={startsOn} onChange={(e) => e.target.value && setStartsOn(e.target.value)} className={inputClass} />
          </Field>
        </div>
        <div className="flex flex-wrap gap-3 text-xs text-stone-600">
          {(["free", "partly", "full", "mine"] as const).map((k) => (
            <span key={k} className="flex items-center gap-1">
              <span className={cx("inline-block h-3 w-3 rounded-sm border border-stone-200", DAY_TONES[k])} />
              {t(`spots.legend.${k}`)}
            </span>
          ))}
        </div>
        <div className="flex flex-wrap gap-6">
          {months.map((m) => (
            <div key={m.month} className="w-60">
              <p className="mb-2 text-sm font-medium">{month(m.month)}</p>
              <div className="grid grid-cols-7 gap-1">
                {weekdays().map((w, i) => (
                  <span key={`weekday-${i}`} className="text-center text-[11px] text-stone-500">
                    {w}
                  </span>
                ))}
                {Array.from({ length: m.lead }, (_, i) => (
                  <span key={`lead-${i}`} />
                ))}
                {m.days.map((d) => {
                  const inRange = d >= startsOn && d <= endsOn;
                  return (
                    <button
                      key={d}
                      type="button"
                      title={day(d)}
                      onClick={() => setStartsOn(d)}
                      className={cx("rounded px-1 py-1 text-center text-xs tabular-nums", DAY_TONES[tone(byDay.get(d))], inRange && "ring-2 ring-stone-900")}
                    >
                      {Number(d.slice(8))}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </fieldset>

      <fieldset className="space-y-2">
        <legend className="font-medium">{t("spots.step.summary")}</legend>
        <p className="text-sm">{t("spots.dates", { from: day(startsOn), to: day(endsOn) })}</p>
        <p className="text-sm">{ticked.map((c) => text(CITY_NAMES[c])).join(", ") || "—"}</p>
        <p className="text-sm font-medium">
          {t(summary, { price: money(unitPrice * units * ticked.length), unitPrice: money(unitPrice), count: units, cities: ticked.length })}
        </p>
        {adsOn && <p className="text-sm text-stone-600">{t("spots.holdHint")}</p>}
      </fieldset>

      <SubmitButton>{t(adsOn ? "spots.submitPay" : "spots.submit")}</SubmitButton>
    </ActionForm>
  );
}
