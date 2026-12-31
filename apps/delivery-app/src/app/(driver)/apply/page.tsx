import { Alert, Card, PageHeader } from "@stroybazaar/ui";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { DriverForm } from "@/components/driver-form";
import { delivery, getViewer, unwrap } from "@/lib/api";
import { getI18n } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("apply.title") };
}

export default async function ApplyPage() {
  const viewer = await getViewer();
  if (!viewer.signedIn) redirect("/signup?next=/apply");
  if (viewer.driver) redirect("/profile");
  const [{ t }, sizes] = await Promise.all([getI18n(), unwrap((await delivery()).GET("/sizes"))]);
  return (
    <>
      <PageHeader title={t("apply.title")} subtitle={t("apply.intro")} />
      {sizes.length === 0 ? (
        <Alert tone="warning">{t("apply.noSizes")}</Alert>
      ) : (
        <Card className="p-5">
          <DriverForm driver={null} sizes={sizes} />
        </Card>
      )}
    </>
  );
}
