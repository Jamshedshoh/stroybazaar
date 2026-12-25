import "server-only";
import type { Admin, MediaApi } from "@stroybazaar/api-client";
import { admin, media, unwrap } from "./api";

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

export interface CatalogChoice {
  node: Admin["AdminNode"];
  depth: 0 | 1;
}

/**
 * Each category with its groups, in catalog order, for choosing a place (such as a library image's
 * suggested category). Shortcuts are left out.
 */
export async function catalogChoices(): Promise<{ category: Admin["AdminNode"]; choices: CatalogChoice[] }[]> {
  const client = await admin();
  const list = async (parentId?: string) =>
    (await unwrap(client.GET("/catalog/nodes", { params: { query: parentId ? { parentId } : {} } }))).filter((node) => !node.linkToId);
  const categories = await list();
  return Promise.all(
    categories.map(async (category) => {
      const groups = (await list(category.id)).filter((node) => node.level === "group");
      return { category, choices: [{ node: category, depth: 0 as const }, ...groups.map((node) => ({ node, depth: 1 as const }))] };
    }),
  );
}

/**
 * The subgroups a product can be filed under below a category (not shortcuts or the catch-all),
 * from its groups.
 */
export async function subgroupsUnder(categoryId: string): Promise<Admin["AdminNode"][]> {
  const client = await admin();
  const list = async (parentId: string) =>
    (await unwrap(client.GET("/catalog/nodes", { params: { query: { parentId } } }))).filter((node) => !node.linkToId);
  const children = await list(categoryId);
  const below = await Promise.all(children.filter((node) => node.level === "group").map((group) => list(group.id)));
  return [...children, ...below.flat()].filter((node) => node.level === "subgroup" && !node.fallback);
}
