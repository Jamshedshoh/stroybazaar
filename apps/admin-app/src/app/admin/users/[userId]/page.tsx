import { Card, PageHeader, SubmitButton } from "@stroybazaar/ui";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { Stat, Table, Td } from "@/components/console-ui";
import { UserBadges } from "@/components/user-badges";
import { setModerator } from "@/lib/actions";
import { admin, getViewer } from "@/lib/api";
import { getI18n } from "@/lib/i18n";

async function loadUser(userId: string) {
  const { data } = await (await admin()).GET("/users/{userId}", { params: { path: { userId } } });
  return data;
}

export async function generateMetadata({ params }: { params: Promise<{ userId: string }> }): Promise<Metadata> {
  return { title: (await loadUser((await params).userId))?.phone };
}

export default async function UserPage({ params }: { params: Promise<{ userId: string }> }) {
  const user = await loadUser((await params).userId);
  if (!user) notFound();
  const [{ t, date, dateTime }, viewer] = await Promise.all([getI18n(), getViewer()]);
  const isModerator = user.role === "admin";

  return (
    <div className="max-w-3xl space-y-6">
      <Link href="/admin/users" className="text-sm text-stone-600 hover:underline">
        ← {t("users.back")}
      </Link>
      <PageHeader
        title={user.phone}
        subtitle={[user.name, `${t("users.registered")}: ${date(user.createdAt)}`].filter(Boolean).join(" · ")}
        action={<UserBadges user={user} t={t} />}
      />

      <Card className="space-y-3 p-6">
        <h2 className="font-semibold">{t("users.buying")}</h2>
        {user.isBuyer ? (
          <div className="grid grid-cols-2 gap-3">
            <Stat label={t("users.orders")} value={user.orderCount} />
            <Stat label={t("users.rfqs")} value={user.rfqCount} />
          </div>
        ) : (
          <p className="text-sm text-stone-600">{t("users.notBuyer")}</p>
        )}
      </Card>

      <Card className="space-y-2 p-6">
        <h2 className="font-semibold">{t("users.staff")}</h2>
        {user.suppliers.length > 0 ? (
          <ul className="space-y-1 text-sm">
            {user.suppliers.map((supplier) => (
              <li key={supplier.id}>
                {t("users.staffOf")}{" "}
                <Link href={`/admin/suppliers/${supplier.id}`} className="font-medium text-amber-700 hover:underline">
                  {supplier.name}
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-stone-600">{t("users.notStaff")}</p>
        )}
        <p className="text-xs text-stone-500">{t("users.staffHint")}</p>
      </Card>

      <Card className="space-y-3 p-6">
        <h2 className="font-semibold">{t("users.moderator")}</h2>
        <p className="text-sm text-stone-600">{t("users.moderatorHint")}</p>
        {user.id === viewer?.id ? (
          <p className="text-sm text-stone-500">{t("users.isYou")}</p>
        ) : (
          <ActionForm action={setModerator} className="space-y-2">
            <input type="hidden" name="userId" value={user.id} />
            <input type="hidden" name="moderator" value={String(!isModerator)} />
            <SubmitButton variant={isModerator ? "danger" : "secondary"}>
              {isModerator ? t("users.removeModerator") : t("users.makeModerator")}
            </SubmitButton>
          </ActionForm>
        )}
      </Card>

      <section className="space-y-3">
        <h2 className="font-semibold">{t("users.loginHistory")}</h2>
        <Table head={[t("users.when"), t("users.app")]}>
          {user.logins.length === 0 && (
            <tr>
              <Td className="text-stone-500">{t("users.noLogins")}</Td>
              <Td />
            </tr>
          )}
          {user.logins.map((login) => (
            <tr key={login.at + login.app}>
              <Td className="whitespace-nowrap">{dateTime(login.at)}</Td>
              <Td>{t(`users.app.${login.app}`)}</Td>
            </tr>
          ))}
        </Table>
      </section>
    </div>
  );
}
