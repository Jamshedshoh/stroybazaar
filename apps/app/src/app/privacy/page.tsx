import { Alert, PageHeader } from "@stroybazaar/ui";
import type { Metadata } from "next";
import Link from "next/link";
import { getI18n } from "@/lib/i18n";
import { APPROVED, PRIVACY } from "@/lib/privacy";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("privacy.title") };
}

/** Also the address the app shops ask for. */
export default async function PrivacyPage() {
  const { t, locale } = await getI18n();
  const policy = PRIVACY[locale];
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader title={t("privacy.title")} subtitle={policy.intro} />
      {!APPROVED && <Alert tone="warning">{policy.draft}</Alert>}
      {policy.sections.map(({ title, points }) => (
        <section key={title} className="space-y-2">
          <h2 className="text-lg font-semibold">{title}</h2>
          <ul className="list-disc space-y-1 pl-5 text-stone-700">
            {points.map((point) => (
              <li key={point}>{point}</li>
            ))}
          </ul>
        </section>
      ))}
      <Link href="/delete-account" className="font-medium text-brand-700 underline">
        {t("privacy.delete")}
      </Link>
    </div>
  );
}
