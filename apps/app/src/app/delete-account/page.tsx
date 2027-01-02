import { ButtonLink, PageHeader } from "@stroybazaar/ui";
import type { Metadata } from "next";
import { getViewer } from "@/lib/api";
import { getI18n } from "@/lib/i18n";
import { PRIVACY } from "@/lib/privacy";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("privacy.delete") };
}

/** How to have an account deleted, also without the app: the app shops ask for this page. */
export default async function DeleteAccountPage() {
  const [{ t, locale }, viewer] = await Promise.all([getI18n(), getViewer()]);
  const { deleteTitle, deleteSteps, deleteNote } = PRIVACY[locale];
  const write = "/help/requests/new";
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader title={deleteTitle} subtitle={deleteNote} />
      <ul className="list-disc space-y-1 pl-5 text-stone-700">
        {deleteSteps.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ul>
      <ButtonLink href={viewer ? write : `/login?next=${encodeURIComponent(write)}`}>{t(viewer ? "help.writeTitle" : "help.signInToWrite")}</ButtonLink>
    </div>
  );
}
