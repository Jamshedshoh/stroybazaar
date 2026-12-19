import type { MediaApi } from "@stroybazaar/api-client";
import { Card, PageHeader, SubmitButton } from "@stroybazaar/ui";
import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { LocalizedInputs } from "@/components/console-ui";
import { MediaThumb } from "@/components/media-thumb";
import { deleteMedia, saveMedia } from "@/lib/actions";
import { media, unwrap } from "@/lib/api";
import { getI18n } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("nav.moderation") };
}

const STATUSES = ["pending", "rejected", "approved"] as const satisfies MediaApi["MediaTextStatus"][];

export default async function ModerationPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { status: requested } = await searchParams;
  const status = STATUSES.find((s) => s === requested) ?? "pending";
  const [{ t, text, dateTime }, queue] = await Promise.all([
    getI18n(),
    unwrap((await media()).GET("/moderation", { params: { query: { status, pageSize: 50 } } })),
  ]);

  return (
    <div className="max-w-5xl space-y-6">
      <PageHeader title={t("nav.moderation")} subtitle={t("moderation.intro")} />

      <nav className="flex gap-1 border-b border-stone-200">
        {STATUSES.map((s) => (
          <Link
            key={s}
            href={`/admin/moderation?status=${s}`}
            className={`-mb-px border-b-2 px-3 py-1.5 text-sm ${
              s === status ? "border-brand-600 font-medium text-brand-700" : "border-transparent text-stone-600 hover:text-stone-900"
            }`}
          >
            {t(`moderation.${s}`)}
            {s === status && ` (${queue.total})`}
          </Link>
        ))}
      </nav>

      {status === "pending" && queue.total > 0 && <p className="text-sm text-stone-600">{t("moderation.translateHint")}</p>}

      {queue.items.length === 0 ? (
        <p className="text-sm text-stone-500">{t("moderation.empty")}</p>
      ) : (
        queue.items.map((item) => (
          <Card key={item.id} className="flex flex-col gap-5 p-5 sm:flex-row">
            <div className="space-y-1 text-sm">
              <MediaThumb url={item.url} size="h-40 w-40" />
              <p className="font-medium">{item.supplierName ?? "—"}</p>
              <p className="text-stone-500">{dateTime(item.createdAt)}</p>
            </div>
            <div className="flex-1 space-y-3">
              <ActionForm action={saveMedia} className="space-y-4">
                <input type="hidden" name="mediaId" value={item.id} />
                <LocalizedInputs name="caption" label={t("field.caption")} value={item.caption ?? undefined} t={t} required={false} />
                <LocalizedInputs name="description" label={t("field.description")} value={item.description ?? undefined} t={t} required={false} />
                <div className="flex gap-2">
                  <SubmitButton size="sm" name="decision" value="approve">
                    {t("moderation.approve")}
                  </SubmitButton>
                  {item.textStatus !== "rejected" && (
                    <SubmitButton size="sm" variant="secondary" name="decision" value="reject">
                      {t("moderation.reject")}
                    </SubmitButton>
                  )}
                </div>
              </ActionForm>
              <ActionForm action={deleteMedia} successMessage={false}>
                <input type="hidden" name="mediaId" value={item.id} />
                <SubmitButton size="sm" variant="ghost">
                  {t("common.delete")}
                </SubmitButton>
              </ActionForm>
            </div>
          </Card>
        ))
      )}
    </div>
  );
}
