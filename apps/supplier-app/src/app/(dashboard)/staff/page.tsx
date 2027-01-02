import { signInCountries, unwrap } from "@stroybazaar/api-client";
import { phoneCountries } from "@stroybazaar/shared";
import { Alert, Badge, Card, Field, inputClass, PageHeader, PhoneInput, SubmitButton } from "@stroybazaar/ui";
import type { Metadata } from "next";
import { ActionForm } from "@/components/action-form";
import { addStaff, removeStaff, setStaffMaster } from "@/lib/actions";
import { requireSupplier, supplierApi } from "@/lib/api";
import { AUTH_API_URL } from "@/lib/config";
import { getI18n } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("staff.title") };
}

/** The supplier's people, for its masters to add and remove. */
export default async function StaffPage() {
  const [{ t, locale }, { supplier }] = await Promise.all([getI18n(), requireSupplier("/staff")]);
  if (!supplier.isMaster) {
    return (
      <>
        <PageHeader title={t("staff.title")} />
        <Alert tone="warning">{t("staff.notMaster")}</Alert>
      </>
    );
  }
  const [staff, allowed] = await Promise.all([unwrap((await supplierApi()).GET("/staff")), signInCountries(AUTH_API_URL)]);
  const masters = staff.filter((member) => member.isMaster).length;
  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader title={t("staff.title")} subtitle={t("staff.hint")} />
      <Card className="p-5">
        <ul className="divide-y divide-stone-100">
          {staff.map((member) => (
            <li key={member.userId} className="space-y-2 py-3 text-sm first:pt-0 last:pb-0">
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="font-medium">{member.name ?? member.phone}</span>
                {member.isYou && <span className="text-stone-500">({t("staff.you")})</span>}
                {member.name && <span className="text-stone-600">{member.phone}</span>}
                {member.isMaster && <Badge tone="info">{t("staff.master")}</Badge>}
              </p>
              {member.unconfirmed && !member.isYou && <Alert tone="warning">{t("staff.unconfirmed")}</Alert>}
              {member.isMaster && masters === 1 ? (
                <p className="text-stone-500">{t("staff.onlyMaster")}</p>
              ) : (
                <details key={String(member.isMaster)}>
                  <summary className="cursor-pointer text-brand-700">{t("staff.change")}</summary>
                  <div className="mt-3 space-y-4">
                    <ActionForm action={setStaffMaster} className="space-y-2" successMessage={false}>
                      <input type="hidden" name="supplierId" value={supplier.id} />
                      <input type="hidden" name="userId" value={member.userId} />
                      <input type="hidden" name="isMaster" value={String(!member.isMaster)} />
                      {!member.isMaster && <p className="text-stone-600">{t("staff.makeMasterHint")}</p>}
                      <SubmitButton size="sm" variant="secondary">
                        {t(member.isMaster ? "staff.unmakeMaster" : "staff.makeMaster")}
                      </SubmitButton>
                    </ActionForm>
                    <ActionForm action={removeStaff} className="space-y-2" successMessage={false}>
                      <input type="hidden" name="supplierId" value={supplier.id} />
                      <input type="hidden" name="userId" value={member.userId} />
                      <p className="text-stone-600">{t("staff.removeHint")}</p>
                      <SubmitButton size="sm" variant="secondary">
                        {t("staff.remove")}
                      </SubmitButton>
                    </ActionForm>
                  </div>
                </details>
              )}
            </li>
          ))}
        </ul>
      </Card>
      <Card className="p-5">
        {/* key: the form empties once the person is in the list. */}
        <ActionForm key={staff.length} action={addStaff} className="space-y-3" successMessage={false} keepInput>
          <h2 className="font-semibold">{t("staff.add")}</h2>
          <p className="text-sm text-stone-600">{t("staff.addHint")}</p>
          <input type="hidden" name="supplierId" value={supplier.id} />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t("staff.name")}>
              <input name="name" required maxLength={100} autoComplete="off" className={inputClass} />
            </Field>
            <Field label={t("staff.phone")}>
              <PhoneInput countries={phoneCountries(allowed, locale)} label={t("staff.phone")} countryLabel={t("login.country")} />
            </Field>
          </div>
          <SubmitButton size="sm">{t("staff.add")}</SubmitButton>
        </ActionForm>
      </Card>
    </div>
  );
}
