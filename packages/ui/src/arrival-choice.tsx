"use client";

import { ARRIVAL_CHOICES, trackingTexts, type Locale } from "@stroybazaar/shared";
import { useState } from "react";
import { inputClass } from "./ui";

/** When the goods should arrive: quick answers, or a date and time in Tajikistan. Sends `in` and `at`, for `readArrival`. */
export function ArrivalChoice({ locale, optional = false }: { locale: Locale; /** Offers saying nothing, and starts with it. */ optional?: boolean }) {
  const t = trackingTexts[locale];
  const choices = optional ? (["none", ...ARRIVAL_CHOICES] as const) : ARRIVAL_CHOICES;
  const [choice, setChoice] = useState<string>(optional ? "none" : "60");
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {choices.map((value) => (
          <label key={value} className="cursor-pointer rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm has-checked:border-brand-600 has-checked:bg-brand-50 has-checked:font-medium has-focus-visible:ring-2 has-focus-visible:ring-brand-500">
            <input type="radio" name="in" value={value} checked={choice === value} onChange={() => setChoice(value)} className="sr-only" />
            {t[`track.in.${value}`]}
          </label>
        ))}
      </div>
      {choice === "other" && <input type="datetime-local" name="at" required aria-label={t["track.in.other"]} className={inputClass} />}
    </div>
  );
}
