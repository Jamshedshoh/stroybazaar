"use client";

import type { Api } from "@stroybazaar/api-client";
import { cx, inputClass } from "@stroybazaar/ui";
import { PenLine, Search } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { useI18n } from "./i18n-provider";

type Suggestion = Api["ProductSuggestion"];

/**
 * Finds a product as the buyer types. The last option always adds the typed text as it is, so an
 * item nobody lists can be asked for, also while the search is loading or can't be reached.
 */
export function RfqProductSearch({
  excludeIds,
  onPick,
  onCustom,
}: {
  excludeIds: string[];
  onPick: (product: Suggestion) => void;
  onCustom: (name: string) => void;
}) {
  const { t, text } = useI18n();
  const listId = useId();
  const [value, setValue] = useState("");
  const [found, setFound] = useState<Suggestion[]>([]);
  const [status, setStatus] = useState<"loading" | "done" | "failed">("done");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const search = value.trim();

  useEffect(() => {
    setActive(-1);
    if (!search) {
      setFound([]);
      setStatus("done");
      return;
    }
    setStatus("loading");
    // Aborted when the text changes, so an older answer never replaces a newer one.
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/rfqs/suggestions?${new URLSearchParams({ search })}`, { signal: controller.signal });
        if (!res.ok) throw new Error(`Search failed with ${res.status}`);
        const items = (await res.json()) as Suggestion[];
        if (controller.signal.aborted) return;
        setFound(items);
        setStatus("done");
        setActive(-1);
      } catch {
        if (controller.signal.aborted) return;
        setFound([]);
        setStatus("failed");
        setActive(-1);
      }
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [search]);

  const products = found.filter((product) => !excludeIds.includes(product.id));
  const customIndex = products.length;
  const shown = open && search !== "";

  const choose = (index: number) => {
    const product = products[index];
    if (product) onPick(product);
    else onCustom(search);
    setValue("");
    setOpen(false);
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Enter") {
      // Never submits the request from here.
      event.preventDefault();
      if (shown && active >= 0) choose(active);
      else setOpen(true);
    } else if (event.key === "Escape") {
      setOpen(false);
    } else if ((event.key === "ArrowDown" || event.key === "ArrowUp") && search) {
      event.preventDefault();
      setOpen(true);
      const count = customIndex + 1;
      setActive((current) => (event.key === "ArrowDown" ? (current + 1) % count : (Math.max(current, 0) - 1 + count) % count));
    }
  };

  const option = (index: number) => ({
    id: `${listId}-${index}`,
    role: "option" as const,
    "aria-selected": index === active,
    // Keeps the focus in the field, so the list isn't closed before the click lands.
    onMouseDown: (event: React.MouseEvent) => event.preventDefault(),
    onClick: () => choose(index),
    onMouseEnter: () => setActive(index),
    className: cx("cursor-pointer px-4 py-2.5 text-sm", index === active && "bg-brand-50"),
  });

  return (
    <div className="relative">
      <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-stone-400" />
      <input
        type="text"
        role="combobox"
        aria-label={t("rfq.form.addProduct")}
        aria-expanded={shown}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={shown && active >= 0 ? `${listId}-${active}` : undefined}
        autoComplete="off"
        maxLength={100}
        value={value}
        onChange={(event) => {
          setValue(event.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={onKeyDown}
        placeholder={t("rfq.form.search")}
        className={cx(inputClass, "pl-9")}
      />
      {shown && (
        <div className="absolute z-20 mt-1 max-h-96 w-full overflow-y-auto rounded-lg border border-stone-200 bg-white shadow-lg">
          {products.length === 0 && (
            <p role="status" className="px-4 py-2.5 text-sm text-stone-500">
              {t(status === "loading" ? "common.loading" : status === "failed" ? "rfq.form.searchFailed" : "rfq.form.nothingFound")}
            </p>
          )}
          <ul id={listId} role="listbox" aria-label={t("rfq.form.addProduct")}>
            {products.map((product, index) => (
              <li key={product.id} {...option(index)}>
                <span className="block font-medium">{text(product.name)}</span>
                <span className="block text-xs text-stone-500">
                  {[product.supplierName, text(product.unit), product.category && text(product.category)].filter(Boolean).join(" · ")}
                </span>
              </li>
            ))}
            <li key="custom" {...option(customIndex)}>
              <span className="flex items-center gap-2 font-medium text-brand-700">
                <PenLine className="h-4 w-4 shrink-0" />
                <span className="min-w-0 break-words">{t("rfq.form.addCustom", { name: search })}</span>
              </span>
            </li>
          </ul>
        </div>
      )}
    </div>
  );
}
