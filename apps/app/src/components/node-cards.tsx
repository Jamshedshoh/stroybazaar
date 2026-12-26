import { materialArt } from "./material-art";
import type { Api } from "@stroybazaar/api-client";
import type { Translator } from "@stroybazaar/shared";
import { CatalogIcon, cx } from "@stroybazaar/ui";
import Link from "next/link";
import { catalogHref } from "@/lib/catalog";
import type { WebDictionary } from "@/lib/dictionaries";

/** Catalog nodes as cards with their icon and how many products they hold in the buyer's city (an empty one says so). */
export function NodeCards({ nodes, i18n, large = false }: { nodes: Api["CatalogNodeCard"][]; i18n: Translator<WebDictionary>; large?: boolean }) {
  const { t, text, number } = i18n;
  return (
    <ul className={cx("grid gap-3", large ? "grid-cols-2 sm:grid-cols-4 lg:grid-cols-7" : "grid-cols-2 sm:grid-cols-3 lg:grid-cols-5")}>
      {nodes.map((node) => (
        <li key={node.id}>
          <Link
            href={catalogHref(node.linkToId ?? node.id)}
            className={cx(
              "shop-tile flex h-full items-center gap-2 text-sm wrap-anywhere",
              large ? "flex-col p-3 text-center" : "p-3",
            )}
          >
            {(node.icon?.kind === "builtin" && large ? materialArt(node.id, "size-16 sm:size-20") : null) ?? (
            <span className={cx("grid shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-700", large ? "h-12 w-12" : "h-9 w-9")}>
              <CatalogIcon icon={node.icon} className={large ? "h-6 w-6" : "h-5 w-5"} />
            </span>)}
            <span className="min-w-0">
              <span className={cx("block leading-snug", large ? "text-sm font-semibold" : "font-medium")}>{text(node.name)}</span>
              <span className={cx("text-xs", node.count > 0 ? "text-stone-500" : "text-stone-500")}>
                {node.count > 0 ? t("catalog.results", { count: number(node.count) }) : t("catalog.noOffers")}
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
