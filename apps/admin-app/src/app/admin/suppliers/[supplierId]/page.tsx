import { signInCountries, type Admin } from "@stroybazaar/api-client";
import { phoneCountries } from "@stroybazaar/shared";
import { Alert, Badge, Card, Field, inputClass, PageHeader, PhoneInput, SubmitButton } from "@stroybazaar/ui";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { SupplierStatusBadge } from "@/components/console-ui";
import { SupplierPass } from "@/components/supplier-pass";
import { SupplierFields } from "@/components/supplier-fields";
import { addStaff, removeStaff, setStaffMaster, setSupplierStatus, updateSupplier } from "@/lib/actions";
import { admin, unwrap } from "@/lib/api";
import { AUTH_API_URL } from "@/lib/config";
import { getI18n } from "@/lib/i18n";
import { featuresOf } from "@/lib/promotion";

async function loadSupplier(supplierId: string) {
  const { data } = await (await admin()).GET("/suppliers/{supplierId}", { params: { path: { supplierId } } });
  return data;
}

export async function generateMetadata({ params }: { params: Promise<{ supplierId: string }> }): Promise<Metadata> {
  return { title: (await loadSupplier((await params).supplierId))?.name };
}

export default async function SupplierPage({ params }: { params: Promise<{ supplierId: string }> }) {
  const supplier = await loadSupplier((await params).supplierId);
  if (!supplier) notFound();
  const [i18n, staff, promotion, allowed] = await Promise.all([
    getI18n(),
    unwrap((await admin()).GET("/suppliers/{supplierId}/staff", { params: { path: { supplierId: supplier.id } } })),
    unwrap((await admin()).GET("/settings/promotion")),
    signInCountries(AUTH_API_URL),
  ]);
  const features = featuresOf(promotion.flags, supplier);
  const { t, date } = i18n;

  const transitions: { status: Admin["SupplierStatus"]; label: string; variant: "primary" | "danger" | "secondary" }[] =
    supplier.status === "pending"
      ? [
          { status: "verified", label: t("suppliers.verify"), variant: "primary" },
          { status: "suspended", label: t("suppliers.suspend"), variant: "danger" },
        ]
      : supplier.status === "verified"
        ? [{ status: "suspended", label: t("suppliers.suspend"), variant: "danger" }]
        : [{ status: "verified", label: t("suppliers.reinstate"), variant: "secondary" }];

  return (
    <div className="max-w-3xl space-y-6">
      <Link href="/admin/suppliers" className="text-sm text-stone-600 hover:underline">
        ← {t("suppliers.title")}
      </Link>
      <PageHeader
        title={supplier.name}
        subtitle={`${t("common.created")}: ${date(supplier.createdAt)} · ${t("field.products")}: ${supplier.productCount}`}
        action={<SupplierStatusBadge status={supplier.status} t={t} />}
      />

      <Card className="space-y-3 p-6">
        <h2 className="font-semibold">{t("field.status")}</h2>
        <p className="text-sm text-stone-600">{t("suppliers.statusHint")}</p>
        <div className="flex flex-wrap gap-2">
          {transitions.map((transition) => (
            <ActionForm key={transition.status} action={setSupplierStatus} className="space-y-2" successMessage={false}>
              <input type="hidden" name="supplierId" value={supplier.id} />
              <input type="hidden" name="status" value={transition.status} />
              <SubmitButton variant={transition.variant}>{transition.label}</SubmitButton>
            </ActionForm>
          ))}
        </div>
      </Card>

      <Card className="space-y-3 p-6">
        <h2 className="font-semibold">{t("promotion.features")}</h2>
        {features.length ? (
          <ul className="flex flex-wrap gap-2">
            {features.map((key) => (
              <li key={key} className="rounded-full bg-stone-100 px-3 py-1 text-sm">
                {t(`feature.${key}`)}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-stone-600">{t("promotion.noFeatures")}</p>
        )}
        <Link href="/admin/settings" className="text-sm font-medium text-stone-700 underline-offset-2 hover:underline">
          {t("promotion.change")}
        </Link>
      </Card>

      <SupplierPass supplierId={supplier.id} />

      <Card className="space-y-4 p-6">
        <div>
          <h2 className="font-semibold">{t("staff.title")}</h2>
          <p className="text-sm text-stone-600">{t("staff.hint")}</p>
        </div>
        {staff.length > 0 && !staff.some((member) => member.isMaster) && <Alert tone="warning">{t("staff.noMaster")}</Alert>}
        {staff.length === 0 ? (
          <p className="text-sm text-stone-500">{t("staff.empty")}</p>
        ) : (
          <ul className="divide-y divide-stone-100 rounded-lg border border-stone-200">
            {staff.map((member) => (
              <li key={member.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 text-sm">
                <span className="font-medium">{member.phone}</span>
                {(member.staffName ?? member.name) && <span className="text-stone-600">{member.staffName ?? member.name}</span>}
                {member.isMaster && <Badge tone="info">{t("staff.master")}</Badge>}
                <span className="text-stone-500">
                  {t("common.created")}: {date(member.createdAt)}
                </span>
                <ActionForm action={setStaffMaster} className="ml-auto space-y-2" successMessage={false}>
                  <input type="hidden" name="supplierId" value={supplier.id} />
                  <input type="hidden" name="userId" value={member.id} />
                  <input type="hidden" name="isMaster" value={String(!member.isMaster)} />
                  <SubmitButton variant="secondary" size="sm">
                    {t(member.isMaster ? "staff.unmakeMaster" : "staff.makeMaster")}
                  </SubmitButton>
                </ActionForm>
                <ActionForm action={removeStaff} className="space-y-2" successMessage={false}>
                  <input type="hidden" name="supplierId" value={supplier.id} />
                  <input type="hidden" name="userId" value={member.id} />
                  <SubmitButton variant="secondary" size="sm">
                    {t("staff.remove")}
                  </SubmitButton>
                </ActionForm>
              </li>
            ))}
          </ul>
        )}
        {staff.length > 0 && <p className="text-xs text-stone-500">{t("staff.removeHint")}</p>}
        <ActionForm action={addStaff} className="space-y-3" successMessage={false}>
          <input type="hidden" name="supplierId" value={supplier.id} />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t("field.phone")}>
              <PhoneInput countries={phoneCountries(allowed, i18n.locale)} label={t("field.phone")} countryLabel={t("login.country")} />
            </Field>
            <Field label={t("staff.nameOptional")}>
              <input name="name" className={inputClass} />
            </Field>
          </div>
          <SubmitButton size="sm">{t("staff.add")}</SubmitButton>
        </ActionForm>
      </Card>

      <Card className="p-6">
        <h2 className="mb-4 font-semibold">{t("suppliers.details")}</h2>
        <ActionForm action={updateSupplier} className="space-y-5">
          <input type="hidden" name="supplierId" value={supplier.id} />
          <SupplierFields supplier={supplier} i18n={i18n} />
          <SubmitButton>{t("common.save")}</SubmitButton>
        </ActionForm>
      </Card>
    </div>
  );
}
