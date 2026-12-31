import type { Metadata } from "next";
import { SignInPage } from "@/components/sign-in-page";
import { getI18n } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("signup.title") };
}

export default async function Page({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  return <SignInPage kind="signup" next={(await searchParams).next} />;
}
