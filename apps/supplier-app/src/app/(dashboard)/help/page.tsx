import { HelpView, PageHeader } from "@stroybazaar/ui";
import type { Metadata } from "next";
import { requireSupplier, supplierApi, unwrap } from "@/lib/api";
import { getI18n } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("help.title") };
}

/** The suppliers' FAQs and Telegram links, the suppliers' group among them. */
export default async function HelpPage() {
  await requireSupplier("/help");
  const [{ t, locale }, page] = await Promise.all([getI18n(), unwrap((await supplierApi()).GET("/help"))]);
  return (
    <div className="max-w-3xl">
      <PageHeader title={t("help.title")} subtitle={t("help.subtitle")} />
      <HelpView page={page} locale={locale} t={t} />
    </div>
  );
}
