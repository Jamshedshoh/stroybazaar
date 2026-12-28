import type { Api } from "@stroybazaar/api-client";
import { paragraphs, pickText, type Locale } from "@stroybazaar/shared";
import { ChevronDown } from "lucide-react";
import { buttonClass, EmptyState } from "./ui";

/** Texts the Help page needs; each app's dictionary has them, `help.group` naming that app's own group. */
export type HelpTextKey = "help.empty" | "help.community" | "help.news" | "help.group" | "help.support";

/**
 * A Help page as the buyer API or supplier-api serves it: each section's questions open one at a time, answers
 * split into paragraphs on blank lines, then the Telegram links that are set (opening in a new tab).
 */
export function HelpView({
  page,
  locale,
  t,
}: {
  page: Api["HelpPage"];
  locale: Locale;
  t: (key: HelpTextKey) => string;
}) {
  const links: { label: HelpTextKey; url: string }[] = [];
  for (const [label, url] of [
    ["help.news", page.links.news],
    ["help.group", page.links.group],
    ["help.support", page.links.support],
  ] as const) {
    if (url) links.push({ label, url });
  }

  return (
    <div className="space-y-8">
      {page.sections.length === 0 && <EmptyState>{t("help.empty")}</EmptyState>}
      {page.sections.map((section) => (
        <section key={section.id}>
          <h2 className="mb-3 text-lg font-semibold">{pickText(section.title, locale)}</h2>
          <div className="divide-y divide-stone-200 rounded-xl border border-stone-200 bg-white">
            {section.entries.map((entry) => (
              <details key={entry.id} className="group px-5 py-4">
                <summary className="flex cursor-pointer list-none items-start justify-between gap-4 font-medium [&::-webkit-details-marker]:hidden">
                  {pickText(entry.question, locale)}
                  <ChevronDown aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-stone-400 transition group-open:rotate-180" />
                </summary>
                <div className="mt-3 space-y-3 text-sm leading-relaxed whitespace-pre-line text-stone-700">
                  {paragraphs(pickText(entry.answer, locale)).map((paragraph, i) => (
                    <p key={i}>{paragraph}</p>
                  ))}
                </div>
              </details>
            ))}
          </div>
        </section>
      ))}
      {links.length > 0 && (
        <section className="rounded-xl border border-stone-200 bg-white p-5">
          <h2 className="mb-4 font-semibold">{t("help.community")}</h2>
          <div className="flex flex-wrap gap-2">
            {links.map(({ label, url }) => (
              <a
                key={label}
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                className={buttonClass(label === "help.support" ? "secondary" : "primary")}
              >
                {t(label)}
              </a>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
