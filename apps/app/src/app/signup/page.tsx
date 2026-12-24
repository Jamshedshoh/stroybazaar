import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SignUpForm } from "@/components/signup-form";
import { Card } from "@stroybazaar/ui";
import { getViewer } from "@/lib/api";
import { getI18n } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("signup.title") };
}

export default async function SignUpPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  const safeNext = next?.startsWith("/") && !next.startsWith("//") ? next : "/";
  if (await getViewer()) redirect(safeNext);
  const { t } = await getI18n();

  return (
    <Card className="mx-auto max-w-md space-y-6 p-6 sm:p-8">
      <div>
        <h1 className="text-xl font-semibold">{t("signup.title")}</h1>
        <p className="mt-1 text-sm text-stone-600">{t("signup.subtitle")}</p>
      </div>
      <SignUpForm next={safeNext} devHint={process.env.NODE_ENV !== "production"} />
    </Card>
  );
}
