import type { Api, TrackerApi } from "@stroybazaar/api-client";

/** Short human-friendly order reference, e.g. "K3V9QA". */
export const shortId = (id: string) => id.slice(-6).toUpperCase();

/** What can change in an order while its page is open. */
export const orderStamp = ({ status, way, delivery, ownDriver, pickup, cancelled }: Api["Order"], tracking: TrackerApi["Tracking"] | null) =>
  JSON.stringify([status, way, delivery, ownDriver, pickup, cancelled, tracking]);
