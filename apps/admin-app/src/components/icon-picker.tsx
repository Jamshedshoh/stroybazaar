import type { MediaApi } from "@stroybazaar/api-client";
import { CATALOG_ICONS, parseIcon, type Translator } from "@stroybazaar/shared";
import { CatalogIcon, Field } from "@stroybazaar/ui";
import type { AdminDictionary } from "@/lib/dictionaries";

type T = Translator<AdminDictionary>["t"];

const tile =
  "grid h-10 w-10 cursor-pointer place-items-center rounded-md border border-stone-200 bg-white text-stone-700 hover:border-stone-400 peer-checked:border-brand-500 peer-checked:bg-brand-50 peer-checked:ring-2 peer-checked:ring-brand-500 peer-focus-visible:ring-2 peer-focus-visible:ring-stone-400";

/**
 * Chooses a node's icon, sent as `icon`: a built-in name, `media:<id>` of a library image, or ""
 * for the parent's. A file in `iconFile` wins over the choice: it is added to the library and used.
 */
export function IconPicker({
  current,
  library,
  t,
}: {
  current: string | null;
  library: { items: MediaApi["Media"][]; urlOf: (mediaId: string) => string | undefined };
  t: T;
}) {
  const parsed = parseIcon(current);
  // An image past the first 100 of the library still shows, so the current choice stays picked.
  const images = library.items.map((item) => item.id);
  if (parsed?.kind === "media" && !images.includes(parsed.id)) images.unshift(parsed.id);
  const option = (value: string, title: string, content: React.ReactNode) => (
    <label key={value} title={title} className="relative">
      <input type="radio" name="icon" value={value} defaultChecked={(current ?? "") === value} className="peer sr-only" />
      <span className={tile}>{content}</span>
    </label>
  );

  return (
    <details className="rounded-lg border border-stone-200 bg-stone-50 p-3">
      <summary className="flex cursor-pointer items-center gap-2 text-sm font-medium text-stone-700">
        {t("field.icon")}:
        {current ? (
          <CatalogIcon icon={current} imageUrl={library.urlOf} className="h-6 w-6" />
        ) : (
          <span className="font-normal text-stone-500">{t("icons.inherited")}</span>
        )}
        <span className="ml-auto text-xs font-normal text-stone-500">{t("icons.change")}</span>
      </summary>
      <div className="mt-3 space-y-4">
        <div className="flex flex-wrap gap-1.5">
          {option("", t("icons.inherited"), <span className="text-xs text-stone-500">—</span>)}
          {CATALOG_ICONS.map(({ name }) => option(name, name, <CatalogIcon icon={name} className="h-5 w-5" />))}
        </div>
        <div>
          <p className="mb-1.5 text-sm font-medium text-stone-700">{t("icons.library")}</p>
          {images.length === 0 ? (
            <p className="text-sm text-stone-500">{t("library.empty")}</p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {images.map((id) => option(`media:${id}`, id, <CatalogIcon icon={`media:${id}`} imageUrl={library.urlOf} className="h-8 w-8" />))}
            </div>
          )}
        </div>
        <Field label={t("icons.upload")} hint={t("icons.uploadHint")}>
          <input name="iconFile" type="file" accept="image/jpeg,image/png,image/webp" className="block w-full text-sm" />
        </Field>
      </div>
    </details>
  );
}
