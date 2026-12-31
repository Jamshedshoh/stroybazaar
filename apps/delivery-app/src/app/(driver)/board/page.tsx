import { deliveryErrorText, tajikInput } from "@stroybazaar/shared";
import { Alert, Card, EmptyState, Field, inputClass, PageHeader, SubmitButton } from "@stroybazaar/ui";
import type { Metadata } from "next";
import { ActionForm } from "@/components/action-form";
import { DriverState, LoadRefresh, LoadSummary } from "@/components/load-ui";
import { askForLoad, checkBoard, stopAsking } from "@/lib/actions";
import { delivery, requireDriver, stampOf, unwrap } from "@/lib/api";
import { getI18n } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("board.title") };
}

const HOUR = 60 * 60 * 1000;

export default async function BoardPage() {
  const driver = await requireDriver("/board");
  const i18n = await getI18n();
  const { t, tajikTime, locale } = i18n;
  if (!driver.canTakeLoads) {
    return (
      <>
        <PageHeader title={t("board.title")} />
        <DriverState driver={driver} i18n={i18n} fixLink />
      </>
    );
  }
  const loads = await unwrap((await delivery()).GET("/board"));
  // An hour from now, or when the load is ready if that is later.
  const suggested = (readyAt: string) => tajikInput(new Date(Math.max(Date.now() + HOUR, Date.parse(readyAt))));

  return (
    <>
      <PageHeader title={t("board.title")} subtitle={t("board.intro")} action={<LoadRefresh stamp={stampOf(loads)} check={checkBoard} i18n={i18n} />} />
      {loads.length === 0 ? (
        <EmptyState>{t("board.empty")}</EmptyState>
      ) : (
        <ul className="space-y-4">
          {loads.map((load) => (
            <li key={load.id}>
              <Card className="space-y-4 p-5">
                <LoadSummary load={load} i18n={i18n} />
                <p className="text-sm text-stone-500">{t("board.asked", { count: load.asked })}</p>
                {load.myRequest && <Alert tone="success">{t("board.waiting", { time: tajikTime(load.myRequest.arriveAt) })}</Alert>}
                {load.fit === "too_small" ? (
                  <Alert tone="warning">{deliveryErrorText("VEHICLE_TOO_SMALL", locale)}</Alert>
                ) : (
                  <ActionForm action={askForLoad} className="space-y-3">
                    <input type="hidden" name="loadId" value={load.id} />
                    <Field label={t("board.when")}>
                      <input type="datetime-local" name="arriveAt" required defaultValue={load.myRequest ? tajikInput(load.myRequest.arriveAt) : suggested(load.readyAt)} className={inputClass} />
                    </Field>
                    <SubmitButton className="w-full" variant={load.myRequest ? "secondary" : "primary"}>
                      {t(load.myRequest ? "board.change" : "board.ask")}
                    </SubmitButton>
                  </ActionForm>
                )}
                {load.myRequest && (
                  <ActionForm action={stopAsking}>
                    <input type="hidden" name="loadId" value={load.id} />
                    <SubmitButton variant="ghost" size="sm" className="w-full">
                      {t("board.withdraw")}
                    </SubmitButton>
                  </ActionForm>
                )}
              </Card>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
