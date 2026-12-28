import { HelpView, PageHeader } from "@stroybazaar/ui";
import type { Metadata } from "next";
import { api, unwrap } from "@/lib/api";
import { getI18n } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("help.title") };
}

/** The buyers' FAQs and Telegram links; no sign-in needed. */
export default async function HelpPage() {
  const [{ t, locale }, page] = await Promise.all([getI18n(), unwrap((await api()).GET("/help"))]);
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={t("help.title")} subtitle={t("help.subtitle")} />
      <HelpView page={page} locale={locale} t={t} />
    </div>
  );
}
