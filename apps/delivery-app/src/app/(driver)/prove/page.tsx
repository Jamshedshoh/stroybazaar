import { PageHeader } from "@stroybazaar/ui";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ProveForm } from "@/components/prove-form";
import { requireViewer } from "@/lib/api";
import { getI18n } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("prove.title") };
}

export default async function ProvePage() {
  const me = await requireViewer("/prove");
  if (me.proved) redirect("/orders");
  const { t } = await getI18n();
  return (
    <>
      <PageHeader title={t("prove.title")} />
      <ProveForm phone={me.phone} devHint={process.env.NODE_ENV !== "production"} />
    </>
  );
}
