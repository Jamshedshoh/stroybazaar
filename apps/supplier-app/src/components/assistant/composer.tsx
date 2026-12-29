"use client";

import { Alert, buttonClass, cx, inputClass } from "@stroybazaar/ui";
import { ImagePlus, SendHorizontal, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { shrinkPhoto } from "@/lib/shrink-photo";
import { useI18n } from "../i18n-provider";
import { ask, AssistantError } from "./client";

const PHOTOS_MAX = 5;
const TEXT_MAX = 2000;

/** "photosGone": the server no longer has the photos, so they are uploaded again with the next try. */
export type SendResult = "sent" | "notSent" | "photosGone";
type Photo = { key: number; preview: string; blob: Blob; id?: string };

export function Composer({ supplierId, working, disabled, onSend }: { supplierId: string; working: boolean; disabled: boolean; onSend: (text: string, fileIds: string[]) => Promise<SendResult> }) {
  const { t } = useI18n();
  const [text, setText] = useState("");
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const busy = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const nextKey = useRef(0);
  const shown = useRef<Photo[]>([]);
  shown.current = photos;
  useEffect(() => () => shown.current.forEach((photo) => URL.revokeObjectURL(photo.preview)), []);

  // As tall as what is written, up to its CSS limit.
  useEffect(() => {
    if (!box.current) return;
    box.current.style.height = "auto";
    box.current.style.height = `${box.current.scrollHeight + 2}px`;
  }, [text]);

  const add = async (files: File[]) => {
    setError(null);
    for (const file of files) {
      if (shown.current.length >= PHOTOS_MAX) return setError(t("assistant.photosMax", { n: PHOTOS_MAX }));
      try {
        const blob = await shrinkPhoto(file);
        const photo = { key: nextKey.current++, blob, preview: URL.createObjectURL(blob) };
        shown.current = [...shown.current, photo];
        setPhotos(shown.current);
      } catch {
        setError(t("assistant.photoUnreadable"));
      }
    }
  };

  const remove = (photo: Photo) => {
    URL.revokeObjectURL(photo.preview);
    setPhotos((all) => all.filter((p) => p.key !== photo.key));
  };

  const ready = !disabled && !working && !sending && (text.trim() || photos.length > 0);
  const send = async () => {
    if (!ready || busy.current) return;
    busy.current = true;
    setSending(true);
    setError(null);
    try {
      const uploaded = await Promise.all(
        photos.map(async (photo): Promise<Photo & { id: string }> => {
          if (photo.id) return { ...photo, id: photo.id };
          const form = new FormData();
          form.set("file", photo.blob, "photo.jpg");
          return { ...photo, id: (await ask<{ id: string }>("files", supplierId, form)).id };
        }),
      );
      // Kept, so that trying again doesn't upload them twice.
      setPhotos(uploaded);
      const result = await onSend(text.trim(), uploaded.map((photo) => photo.id));
      if (result === "photosGone") setPhotos(uploaded.map((photo) => ({ ...photo, id: undefined })));
      if (result === "sent") {
        uploaded.forEach((photo) => URL.revokeObjectURL(photo.preview));
        setPhotos([]);
        setText("");
      }
    } catch (failure) {
      setError(t(failure instanceof AssistantError && failure.code === "TOO_MANY_PHOTOS" ? "assistant.tooManyPhotos" : "assistant.photoFailed"));
    } finally {
      busy.current = false;
      setSending(false);
    }
  };

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void send();
      }}
      className="space-y-2"
    >
      {error && <Alert>{error}</Alert>}
      {photos.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {photos.map((photo) => (
            <li key={photo.key} className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={photo.preview} alt={t("assistant.photo")} className="h-16 w-16 rounded-lg border border-stone-200 object-cover" />
              <button type="button" disabled={sending} onClick={() => remove(photo)} aria-label={t("assistant.removePhoto")} className="absolute -top-2 -right-2 rounded-full border border-stone-300 bg-white p-1 hover:bg-stone-100">
                <X className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex items-end gap-2">
        <input
          ref={input}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={(event) => {
            const files = [...(event.target.files ?? [])];
            event.target.value = "";
            void add(files);
          }}
        />
        <button type="button" disabled={disabled || sending} onClick={() => input.current?.click()} aria-label={t("assistant.addPhoto")} title={t("assistant.addPhoto")} className={cx(buttonClass("secondary"), "px-2.5")}>
          <ImagePlus className="h-5 w-5" />
        </button>
        <textarea
          ref={box}
          rows={1}
          value={text}
          maxLength={TEXT_MAX}
          readOnly={sending}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            // Enter sends; Shift+Enter starts a line. Not while an input method is composing a word.
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              void send();
            }
          }}
          onPaste={(event) => {
            const files = [...event.clipboardData.files].filter((file) => file.type.startsWith("image/"));
            if (!files.length) return;
            event.preventDefault();
            void add(files);
          }}
          placeholder={t("assistant.write")}
          aria-label={t("assistant.write")}
          // 16 px on phones: a smaller size makes iOS zoom in.
          className={cx(inputClass, "max-h-40 min-h-11 flex-1 resize-none max-sm:text-base")}
        />
        <button type="submit" disabled={!ready} aria-label={t("assistant.send")} title={t("assistant.send")} className={cx(buttonClass(), "px-2.5")}>
          <SendHorizontal className="h-5 w-5" />
        </button>
      </div>
    </form>
  );
}
