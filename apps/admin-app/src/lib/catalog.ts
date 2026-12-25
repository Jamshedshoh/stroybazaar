import "server-only";
import type { MediaApi } from "@stroybazaar/api-client";
import { media, unwrap } from "./api";

/**
 * The newest library images (up to 100), for the icon picker and for drawing `media:<id>` icons.
 * Without the media service the catalog still works: images just don't show.
 */
export async function libraryImages(): Promise<{ items: MediaApi["Media"][]; urlOf: (mediaId: string) => string | undefined }> {
  const items = await unwrap((await media()).GET("/library", { params: { query: { pageSize: 100 } } }))
    .then((page) => page.items)
    .catch((error: unknown) => {
      console.error(error);
      return [];
    });
  const byId = new Map(items.map((item) => [item.id, item.url]));
  // Every image is served at <files>/<id>, so any one URL gives the others' (an older icon may be past the first 100).
  const files = items[0]?.url.replace(/[^/]+$/, "");
  return { items, urlOf: (mediaId) => byId.get(mediaId) ?? (files ? `${files}${mediaId}` : undefined) };
}
