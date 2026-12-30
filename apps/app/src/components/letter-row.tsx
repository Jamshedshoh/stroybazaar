import { letterOf, letterRow, type CatalogQuery, type Translator } from "@stroybazaar/shared";
import { cx } from "@stroybazaar/ui";
import Link from "next/link";
import { catalogHref } from "@/lib/catalog";
import type { WebDictionary } from "@/lib/dictionaries";

const base = "grid h-8 min-w-8 shrink-0 place-items-center rounded-md px-2 text-sm font-medium whitespace-nowrap";

/**
 * The alphabet in the reader's language, under the search: a letter lists the products whose name
 * starts with it, and a second click clears it. Letters none of `names` start with are greyed out.
 */
export function LetterRow({ names, nodeId, query, i18n }: { names: string[]; nodeId?: string; query: CatalogQuery; i18n: Translator<WebDictionary> }) {
  const { t, locale } = i18n;
  const starts = new Set(names.map((name) => letterOf(name, locale)));
  const link = (label: string, letter: string | undefined, current: boolean) => (
    <Link
      key={label}
      href={catalogHref(nodeId, { ...query, letter: current ? undefined : letter })}
      scroll={false}
      prefetch={false}
      aria-current={current ? "true" : undefined}
      className={cx(base, current ? "bg-stone-900 text-white" : "text-stone-700 hover:bg-stone-100")}
    >
      {label}
    </Link>
  );

  return (
    <nav aria-label={t("catalog.letters")} className="flex gap-1 overflow-x-auto pb-1 md:flex-wrap">
      {link(t("catalog.allLetters"), undefined, !query.letter)}
      {letterRow(locale).map(({ key, label }) =>
        key === query.letter || starts.has(key) ? (
          link(label, key, key === query.letter)
        ) : (
          <span key={label} aria-hidden className={cx(base, "text-stone-300")}>
            {label}
          </span>
        ),
      )}
    </nav>
  );
}
