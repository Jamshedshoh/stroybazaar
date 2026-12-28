import { requestListStamp } from "@stroybazaar/shared";
import { ButtonLink, LiveRefresh, PageHeader, RequestList } from "@stroybazaar/ui";
import type { Metadata } from "next";
import Link from "next/link";
import { helpApi, requireViewer, unwrap } from "@/lib/api";
import { getI18n } from "@/lib/i18n";
import { checkMyRequests } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("requests.title") };
}

/** The buyer's requests, Telegram ones included once the chat is linked to the account. */
export default async function MyRequestsPage() {
  await requireViewer("/help/requests");
  const [{ t, locale }, requests] = await Promise.all([getI18n(), unwrap((await helpApi()).GET("/requests"))]);
  return (
    <div className="mx-auto max-w-3xl">
      <Link href="/help" className="text-sm text-stone-500 hover:text-stone-900">
        ← {t("help.title")}
      </Link>
      <PageHeader
        title={t("requests.title")}
        action={
          <div className="flex items-center gap-2">
            <LiveRefresh stamp={requestListStamp(requests)} check={checkMyRequests} locale={locale} labels={{ refresh: t("requests.refresh"), updated: t("requests.refreshedAt"), failed: t("requests.refreshFailed"), outdated: t("requests.refreshOutdated") }} />
            <ButtonLink href="/help/requests/new">{t("requests.new")}</ButtonLink>
          </div>
        }
      />
      <RequestList requests={requests} locale={locale} t={t} hrefFor={(id) => `/help/requests/${id}`} />
    </div>
  );
}
