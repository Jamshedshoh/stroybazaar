import { ButtonLink, Card, HelpView, PageHeader } from "@stroybazaar/ui";
import type { Metadata } from "next";
import { helpApi, requireSupplier, supplierApi, unwrap } from "@/lib/api";
import { getI18n } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("help.title") };
}

/** How many of the supplier's requests have a reply not yet opened; null when help-api can't be reached. */
async function unreadReplies(): Promise<number | null> {
  try {
    const requests = await unwrap((await helpApi()).GET("/supplier/requests"));
    return requests.filter((r) => r.unread).length;
  } catch (error) {
    console.error(`help-api unavailable: ${error instanceof Error ? error.message : "error"}`);
    return null;
  }
}

/** The suppliers' FAQs and Telegram links, the suppliers' group among them, then "Write to us". */
export default async function HelpPage() {
  await requireSupplier("/help");
  const [{ t, locale }, page, unread] = await Promise.all([getI18n(), unwrap((await supplierApi()).GET("/help")), unreadReplies()]);
  return (
    <div className="max-w-3xl space-y-8">
      <div>
        <PageHeader title={t("help.title")} subtitle={t("help.subtitle")} />
        <HelpView page={page} locale={locale} t={t} />
      </div>
      <Card className="space-y-3 p-5">
        <h2 className="font-semibold">{t("help.writeTitle")}</h2>
        <p className="text-sm text-stone-600">{t("help.writeIntro")}</p>
        <div className="flex flex-wrap items-center gap-2">
          <ButtonLink href="/help/requests/new">{t("requests.new")}</ButtonLink>
          <ButtonLink href="/help/requests" variant="secondary">
            {t("requests.title")}
          </ButtonLink>
          {!!unread && <span className="text-sm font-medium text-brand-700">{t("help.unreadCount", { count: unread })}</span>}
        </div>
        {unread === null && <p className="text-sm text-stone-500">{t("help.requestsUnavailable")}</p>}
      </Card>
    </div>
  );
}
