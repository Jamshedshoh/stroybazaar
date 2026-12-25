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
  depth: 0 | 1 | 2;
}

/**
 * Each department with its categories and their groups, in catalog order, for choosing a place
 * (such as a library image's suggested category). Shortcuts are left out.
 */
export async function catalogChoices(): Promise<{ department: Admin["AdminNode"]; choices: CatalogChoice[] }[]> {
  const client = await admin();
  const list = async (parentId?: string) =>
    (await unwrap(client.GET("/catalog/nodes", { params: { query: parentId ? { parentId } : {} } }))).filter((node) => !node.linkToId);
  const departments = await list();
  return Promise.all(
    departments.map(async (department) => {
      const categories = await list(department.id);
      const groups = await Promise.all(categories.map((category) => list(category.id)));
      const choices: CatalogChoice[] = [{ node: department, depth: 0 }];
      categories.forEach((category, i) => {
        choices.push({ node: category, depth: 1 });
        for (const group of groups[i]!.filter((node) => node.level === "group")) choices.push({ node: group, depth: 2 });
      });
      return { department, choices };
    }),
  );
}

/**
 * The product types a product can be filed under below a node (not shortcuts or "Other" types),
 * walking down level by level: a category has a few groups and subgroups.
 */
export async function productTypesUnder(nodeId: string): Promise<Admin["AdminNode"][]> {
  const client = await admin();
  const children = await unwrap(client.GET("/catalog/nodes", { params: { query: { parentId: nodeId } } }));
  const own = children.filter((node) => !node.linkToId);
  const below = await Promise.all(own.filter((node) => node.level !== "productType").map((node) => productTypesUnder(node.id)));
  return [...own.filter((node) => node.level === "productType" && !node.fallback), ...below.flat()];
}
