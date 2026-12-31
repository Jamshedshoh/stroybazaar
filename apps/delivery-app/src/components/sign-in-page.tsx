import { signInCountries } from "@stroybazaar/api-client";
import { phoneCountries } from "@stroybazaar/shared";
import { Card } from "@stroybazaar/ui";
import { redirect } from "next/navigation";
import { getViewer } from "@/lib/api";
import { AUTH_API_URL } from "@/lib/config";
import { getI18n } from "@/lib/i18n";
import { LanguageSwitcher } from "./language-switcher";
import { LoginForm, SignUpForm } from "./sign-in-forms";

/** The login and sign-up pages: the same frame around their form. */
export async function SignInPage({ kind, next }: { kind: "login" | "signup"; next?: string }) {
  const safeNext = next?.startsWith("/") && !next.startsWith("//") ? next : "/";
  if ((await getViewer()).signedIn) redirect(safeNext);
  const [{ t, locale }, allowed] = await Promise.all([getI18n(), signInCountries(AUTH_API_URL)]);
  const Form = kind === "login" ? LoginForm : SignUpForm;
  return (
    <div className="grid min-h-screen place-items-center px-4 py-8">
      <div className="w-full max-w-md space-y-4">
        <div className="flex items-center justify-between gap-2">
          <span className="flex min-w-0 items-center gap-2 font-semibold">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-brand-500 font-bold text-stone-950">S</span>
            {t("app.title")}
          </span>
          <LanguageSwitcher />
        </div>
        <Card className="space-y-6 p-6 sm:p-8">
          <div>
            <h1 className="text-xl font-semibold">{t(`${kind}.title`)}</h1>
            <p className="mt-1 text-sm text-stone-600">{t(`${kind}.subtitle`)}</p>
          </div>
          <Form next={safeNext} devHint={process.env.NODE_ENV !== "production"} countries={phoneCountries(allowed, locale)} />
        </Card>
      </div>
    </div>
  );
}
