import { works } from "./payments";
import { loadPaymentSettings, passLimitReached, premiumAccess } from "@stroybazaar/server";

/** Every premium feature: its price, and what the supplier has of it. */
export async function premiumOffers(supplierId: string) {
  const settings = await loadPaymentSettings();
  return Promise.all(
    settings.prices.map(async ({ feature, price }) => {
      const access = await premiumAccess(supplierId, feature);
      return {
        feature,
        price,
        onSale: access.state !== "open" && (await works(feature)),
        state: access.state,
        hasPass: access.hasPass,
        endsAt: access.endsAt?.toISOString() ?? null,
        trialDays: settings.trialDays,
        limitReached: await passLimitReached(supplierId, access, settings.passUsd),
      };
    }),
  );
}
