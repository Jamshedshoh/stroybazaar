"use client";

import type { MediaApi } from "@stroybazaar/api-client";
import { Alert, buttonClass, inputClass } from "@stroybazaar/ui";
import { Check, ImageOff, Upload } from "lucide-react";
import { useRef, useState, useTransition } from "react";
import { uploadImage } from "@/lib/actions";
import { useI18n } from "./i18n-provider";

type Media = MediaApi["Media"];
type Tab = "library" | "uploads" | "upload";

export interface ImageChoices {
  library: Media[];
  uploads: Media[];
}

/** Product image from the media library or the supplier's uploads; submits as the `mediaId` field. */
export function ImagePicker({
  supplierId,
  choices,
  initial,
}: {
  supplierId: string;
  choices: ImageChoices;
  /** The product's current image, which may not be in the first page of the library. */
  initial?: { id: string; url: string; caption: Media["caption"]; textStatus: Media["textStatus"] } | null;
}) {
  const { t, text } = useI18n();
  const [uploads, setUploads] = useState(choices.uploads);
  const [selected, setSelected] = useState(initial ?? null);
  const [tab, setTab] = useState<Tab>(choices.library.length === 0 && uploads.length > 0 ? "uploads" : "library");
  const [search, setSearch] = useState("");
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();
  const fileInput = useRef<HTMLInputElement>(null);
  const captionInput = useRef<HTMLInputElement>(null);

  const query = search.trim().toLowerCase();
  const library = query
    ? choices.library.filter((m) => [m.caption, m.description].some((x) => x && Object.values(x).some((v) => v.toLowerCase().includes(query))))
    : choices.library;

  const upload = () => {
    const form = new FormData();
    const file = fileInput.current?.files?.[0];
    if (file) form.set("file", file);
    form.set("caption", captionInput.current?.value ?? "");
    setError(undefined);
    startTransition(async () => {
      const result = await uploadImage(supplierId, form);
      if (result.error || !result.media) {
        setError(result.error);
        return;
      }
      setUploads((current) => [result.media!, ...current]);
      if (fileInput.current) fileInput.current.value = "";
      if (captionInput.current) captionInput.current.value = "";
      setSelected(result.media);
      setTab("uploads");
    });
  };

  const grid = (items: Media[]) =>
    items.length === 0 ? (
      <p className="py-6 text-center text-sm text-stone-500">{t("image.empty")}</p>
    ) : (
      <ul className="grid max-h-80 grid-cols-3 gap-2 overflow-y-auto sm:grid-cols-5">
        {items.map((m) => {
          const caption = m.caption ? text(m.caption) : "";
          const isSelected = selected?.id === m.id;
          return (
            <li key={m.id}>
              <button
                type="button"
                onClick={() => setSelected(m)}
                aria-pressed={isSelected}
                title={caption}
                className={`relative block aspect-square w-full overflow-hidden rounded-md border-2 bg-stone-100 ${
                  isSelected ? "border-brand-600" : "border-transparent hover:border-stone-300"
                }`}
              >
                <img src={m.url} alt={caption} loading="lazy" className="h-full w-full object-cover" />
                {isSelected && (
                  <span className="absolute right-1 top-1 rounded-full bg-brand-600 p-0.5 text-white">
                    <Check className="h-3 w-3" />
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    );

  const tabs: [Tab, string][] = [
    ["library", t("image.library")],
    ["uploads", t("image.uploads")],
    ["upload", t("image.upload")],
  ];

  return (
    <fieldset className="space-y-3">
      <legend className="mb-1.5 text-sm font-medium text-stone-700">{t("image.title")}</legend>
      <input type="hidden" name="mediaId" value={selected?.id ?? ""} />

      <div className="flex items-center gap-3">
        <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-md bg-stone-100">
          {selected ? (
            <img src={selected.url} alt="" className="h-full w-full object-cover" />
          ) : (
            <ImageOff className="h-6 w-6 text-stone-400" />
          )}
        </div>
        <div className="space-y-1 text-sm">
          {selected ? (
            <>
              {selected.caption && <p>{text(selected.caption)}</p>}
              {selected.textStatus === "pending" && <p className="text-amber-700">{t("image.pending")}</p>}
              {selected.textStatus === "rejected" && <p className="text-red-700">{t("image.rejected")}</p>}
              <button type="button" onClick={() => setSelected(null)} className={buttonClass("ghost", "sm")}>
                {t("image.remove")}
              </button>
            </>
          ) : (
            <p className="text-stone-500">{t("image.none")}</p>
          )}
        </div>
      </div>

      <div role="tablist" className="flex gap-1 border-b border-stone-200">
        {tabs.map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`-mb-px border-b-2 px-3 py-1.5 text-sm ${
              tab === id ? "border-brand-600 font-medium text-brand-700" : "border-transparent text-stone-600 hover:text-stone-900"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "library" && (
        <div className="space-y-2">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("image.search")}
            className={inputClass}
          />
          {grid(library)}
        </div>
      )}
      {tab === "uploads" && grid(uploads)}
      {tab === "upload" && (
        // Not a nested <form>: these fields sit inside the product form, so they are read by hand
        // and have no name, so the product form doesn't submit them.
        <div className="space-y-2">
          <label className="block text-sm">
            <span className="text-stone-600">{t("image.file")}</span>
            <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp" className="mt-1 block w-full text-sm" />
          </label>
          <label className="block text-sm">
            <span className="text-stone-600">{t("image.caption")}</span>
            <input ref={captionInput} maxLength={200} className={inputClass} />
          </label>
          <button
            type="button"
            disabled={pending}
            onClick={upload}
            className={buttonClass("secondary", "sm")}
          >
            <Upload className="h-4 w-4" /> {t("image.uploadButton")}
          </button>
        </div>
      )}
      {error && <Alert>{error}</Alert>}
    </fieldset>
  );
}
