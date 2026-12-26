import { BrandMark } from "@stroybazaar/ui";
import { Card } from "@stroybazaar/ui";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LanguageSwitcher } from "@/components/language-switcher";
import { LoginForm } from "@/components/login-form";
import { getViewer } from "@/lib/api";
import { getI18n } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("login.title") };
}

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  const viewer = await getViewer();
  if (viewer.status === "ok") redirect("/");
  if (viewer.status === "no-access") redirect("/no-access");
  if (viewer.status === "choose") redirect("/choose");
  const { t } = await getI18n();
  const safeNext = next?.startsWith("/") && !next.startsWith("//") ? next : "/";

  return (
    <div className="grid min-h-dvh place-items-center bg-[#1d2023] px-4 py-10">
      <div className="w-full min-w-0 max-w-md space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 text-white">
          <span className="flex items-center gap-2 font-semibold">
            <BrandMark />
            {t("app.title")}
          </span>
          <LanguageSwitcher />
        </div>
        <Card className="space-y-6 border-t-4 border-t-brand-500 p-6 shadow-xl sm:p-8">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">{t("login.title")}</h1>
            <p className="mt-1 text-sm text-stone-600">{t("login.subtitle")}</p>
          </div>
          <LoginForm next={safeNext} devHint={process.env.NODE_ENV !== "production"} />
        </Card>
      </div>
    </div>
  );
}
