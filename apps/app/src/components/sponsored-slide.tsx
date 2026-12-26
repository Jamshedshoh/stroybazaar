import type { Api } from "@stroybazaar/api-client";
import type { Translator } from "@stroybazaar/shared";
import { buttonClass, cx } from "@stroybazaar/ui";
import type { WebDictionary } from "@/lib/dictionaries";
import { sponsoredHref } from "@/lib/sponsored-href";
import { SponsoredLabel } from "./sponsored";

/** A sponsored campaign, built from its title, rule and supplier; its link counts the click. */
export function CampaignSlide({ entry, i18n, compact = false }: { entry: Api["SponsoredCampaign"]; i18n: Translator<WebDictionary>; compact?: boolean }) {
  const { t, text, day } = i18n;
  const { campaign } = entry;
  return (
    <div className={cx("bg-gradient-to-r from-red-700 to-red-500 text-white", compact ? "px-5 py-5 sm:px-6" : "px-6 py-12 sm:px-10")}>
      <div className="max-w-2xl space-y-3">
        <SponsoredLabel label={t("sponsored.label")} />
        <h2 className={cx("font-semibold tracking-tight", compact ? "text-xl" : "text-3xl sm:text-4xl")}>{text(campaign.title)}</h2>
        <p className="text-red-50">
          {campaign.kind === "percent" && campaign.percent !== null ? t("sponsored.percentOff", { percent: campaign.percent }) : t("sponsored.salePrices")}
        </p>
        <p className="text-sm text-red-100">{t("sponsored.byUntil", { supplier: campaign.supplier.name, date: day(campaign.endsOn) })}</p>
        <div className="pt-1">
          <a href={sponsoredHref(entry.bookingId, `/deals/${campaign.id}`)} className={buttonClass("secondary", compact ? "sm" : "md")}>
            {t("sponsored.see")}
          </a>
        </div>
      </div>
    </div>
  );
}
