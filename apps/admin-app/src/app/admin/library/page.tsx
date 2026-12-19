import { Card, Field, inputClass, PageHeader, SubmitButton } from "@stroybazaar/ui";
import type { Metadata } from "next";
import { ActionForm } from "@/components/action-form";
import { LocalizedInputs } from "@/components/console-ui";
import { MediaThumb } from "@/components/media-thumb";
import { addLibraryImage, deleteMedia, saveMedia } from "@/lib/actions";
import { admin, media, unwrap } from "@/lib/api";
import { getI18n } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("nav.library") };
}

export default async function LibraryPage() {
  const [{ t, text }, categories, library] = await Promise.all([
    getI18n(),
    unwrap((await admin()).GET("/categories")),
    unwrap((await media()).GET("/library", { params: { query: { pageSize: 100 } } })),
  ]);

  const categorySelect = (value?: string | null) => (
    <Field label={t("field.category")}>
      <select name="categoryId" defaultValue={value ?? ""} className={inputClass}>
        <option value="">{t("common.none")}</option>
        {categories.map((c) => (
          <option key={c.id} value={c.id}>
            {text(c.name)}
          </option>
        ))}
      </select>
    </Field>
  );

  return (
    <div className="max-w-5xl space-y-6">
      <PageHeader title={t("nav.library")} subtitle={t("library.intro")} />

      <Card className="p-6">
        <h2 className="mb-4 font-semibold">{t("library.add")}</h2>
        <ActionForm action={addLibraryImage} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t("library.file")}>
              <input name="file" type="file" required accept="image/jpeg,image/png,image/webp" className="block w-full text-sm" />
            </Field>
            {categorySelect()}
            <Field label={t("field.caption")}>
              <input name="caption" maxLength={200} className={inputClass} />
            </Field>
            <Field label={t("field.description")}>
              <input name="description" maxLength={1000} className={inputClass} />
            </Field>
          </div>
          <p className="text-sm text-stone-500">{t("library.textHint")}</p>
          <SubmitButton>{t("library.add")}</SubmitButton>
        </ActionForm>
      </Card>

      {library.items.length === 0 ? (
        <p className="text-sm text-stone-500">{t("library.empty")}</p>
      ) : (
        <div className="space-y-3">
          {library.items.map((item) => (
            <details key={item.id} className="rounded-xl border border-stone-200 bg-white">
              <summary className="flex cursor-pointer items-center gap-4 px-5 py-3">
                <MediaThumb url={item.url} alt={item.caption ? text(item.caption) : ""} size="h-16 w-16" />
                <span className="font-medium">{item.caption ? text(item.caption) : "—"}</span>
                <span className="ml-auto text-sm text-stone-500">
                  {text(categories.find((c) => c.id === item.categoryId)?.name ?? { en: "", ru: "", tj: "" })}
                </span>
              </summary>
              <div className="space-y-4 border-t border-stone-200 p-5">
                <ActionForm action={saveMedia} className="space-y-4">
                  <input type="hidden" name="mediaId" value={item.id} />
                  {categorySelect(item.categoryId)}
                  <LocalizedInputs name="caption" label={t("field.caption")} value={item.caption ?? undefined} t={t} required={false} />
                  <LocalizedInputs name="description" label={t("field.description")} value={item.description ?? undefined} t={t} required={false} />
                  <SubmitButton size="sm">{t("common.save")}</SubmitButton>
                </ActionForm>
                <ActionForm action={deleteMedia} successMessage={false}>
                  <input type="hidden" name="mediaId" value={item.id} />
                  <SubmitButton size="sm" variant="danger">
                    {t("common.delete")}
                  </SubmitButton>
                </ActionForm>
              </div>
            </details>
          ))}
        </div>
      )}
    </div>
  );
}
