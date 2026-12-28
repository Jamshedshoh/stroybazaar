import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SignUpForm } from "@/components/signup-form";
import { Card } from "@stroybazaar/ui";
import { getViewer } from "@/lib/api";
import { AUTH_API_URL } from "@/lib/config";
import { getI18n } from "@/lib/i18n";
import { signInCountries } from "@stroybazaar/api-client";
import { phoneCountries } from "@stroybazaar/shared";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("signup.title") };
}

export default async function SignUpPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  const safeNext = next?.startsWith("/") && !next.startsWith("//") ? next : "/";
  if (await getViewer()) redirect(safeNext);
  const [{ t, locale }, allowed] = await Promise.all([getI18n(), signInCountries(AUTH_API_URL)]);

  return (
    <Card className="mx-auto max-w-md space-y-6 p-6 sm:p-8">
      <div>
        <h1 className="text-xl font-semibold">{t("signup.title")}</h1>
        <p className="mt-1 text-sm text-stone-600">{t("signup.subtitle")}</p>
      </div>
      <SignUpForm next={safeNext} devHint={process.env.NODE_ENV !== "production"} countries={phoneCountries(allowed, locale)} />
    </Card>
  );
}
