import type { Admin } from "@stroybazaar/api-client";

export const FEATURE_KEYS: Admin["FeatureKey"][] = ["campaigns", "deal.percent", "deal.fixedPrice", "spots"];
export const CAMPAIGN_STATES: Admin["CampaignState"][] = ["pending", "scheduled", "running", "paused", "ended", "rejected", "cancelled"];

type Flag = Admin["PromotionSettings"]["flags"][number];

/** admin-api's rule: `all` means verified, `chosen` means picked and not suspended; a deal kind also needs campaigns (spots doesn't). */
export function featuresOf(flags: Flag[], supplier: { id: string; status: Admin["SupplierStatus"] }): Admin["FeatureKey"][] {
  const allows = (key: Admin["FeatureKey"]) => {
    const flag = flags.find((f) => f.key === key);
    if (!flag || supplier.status === "suspended") return false;
    if (flag.mode === "all") return supplier.status === "verified";
    return flag.mode === "chosen" && flag.suppliers.some((s) => s.id === supplier.id);
  };
  return FEATURE_KEYS.filter((key) => allows(key) && (!key.startsWith("deal.") || allows("campaigns")));
}

export const SPOT_PLACEMENTS: Admin["SpotPlacement"][] = ["homeCarousel", "homeDeals", "categoryBanner", "categoryPinned"];
export const CATEGORY_PLACEMENTS: Admin["SpotPlacement"][] = ["categoryBanner", "categoryPinned"];
export const DEFAULT_PLACES: Record<Admin["SpotPlacement"], number> = { homeCarousel: 4, homeDeals: 2, categoryBanner: 2, categoryPinned: 2 };
