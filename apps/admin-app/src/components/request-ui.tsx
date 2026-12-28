import type { HelpApi } from "@stroybazaar/api-client";
import type { Translator } from "@stroybazaar/shared";
import { Badge } from "@stroybazaar/ui";
import type { AdminDictionary } from "@/lib/dictionaries";

type T = Translator<AdminDictionary>;

export const REQUEST_STATUSES: HelpApi["HelpRequestStatus"][] = ["new", "open", "waiting", "closed"];

const TONES = { new: "warning", open: "info", waiting: "neutral", closed: "success" } as const;

export function RequestStatusBadge({ status, t }: { status: HelpApi["HelpRequestStatus"]; t: T["t"] }) {
  return <Badge tone={TONES[status]}>{t(`requests.status.${status}`)}</Badge>;
}
