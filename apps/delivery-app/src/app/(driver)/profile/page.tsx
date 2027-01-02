import { Card, PageHeader } from "@stroybazaar/ui";
import type { Metadata } from "next";
import { PasswordSettings } from "@/components/password-settings";
import { requireViewer } from "@/lib/api";
import { getI18n } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("profile.title") };
}

export default async function ProfilePage() {
  const me = await requireViewer("/profile");
  const { t } = await getI18n();
  return (
    <div className="space-y-6">
      <PageHeader title={t("profile.title")} />
      <Card className="space-y-1 p-5">
        <p className="font-medium">{me.phone}</p>
        {me.suppliers.length > 0 && <p className="text-sm text-stone-600">{t("orders.suppliers", { names: me.suppliers.map((supplier) => supplier.name).join(", ") })}</p>}
      </Card>
      <PasswordSettings />
    </div>
  );
}
