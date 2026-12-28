import { LifeBuoy } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PasswordSettings } from "@/components/password-settings";
import { ProfileForm } from "@/components/profile-form";
import { TelegramSettings } from "@/components/telegram-settings";
import { Card, PageHeader } from "@stroybazaar/ui";
import { telegramStatus } from "@/lib/actions";
import { requireViewer } from "@/lib/api";
import { getI18n } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("account.title") };
}

export default async function AccountPage() {
  const viewer = await requireViewer("/account");
  const [{ t }, telegram] = await Promise.all([getI18n(), telegramStatus()]);
  return (
    <div className="mx-auto max-w-lg">
      <PageHeader title={t("account.title")} />
      <Card className="space-y-6 p-6">
        <div>
          <p className="text-sm text-stone-500">{t("account.phone")}</p>
          <p className="font-medium">{viewer.phone}</p>
        </div>
        <ProfileForm name={viewer.name ?? ""} language={viewer.language} />
      </Card>
      <Card className="mt-6 p-6">
        <PasswordSettings />
      </Card>
      {/* Left out when auth-api couldn't say. */}
      {telegram && (
        <Card className="mt-6 p-6">
          <TelegramSettings view={telegram} />
        </Card>
      )}
      <Link href="/help" className="mt-6 flex items-center gap-2 text-sm font-medium text-stone-700 hover:text-stone-900">
        <LifeBuoy className="h-4 w-4" /> {t("account.help")}
      </Link>
    </div>
  );
}
