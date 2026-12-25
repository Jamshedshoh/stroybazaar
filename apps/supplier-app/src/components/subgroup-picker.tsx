"use client";

import type { SupplierApi } from "@stroybazaar/api-client";
import { buttonClass, inputClass } from "@stroybazaar/ui";
import { ChevronRight, FolderTree, Search } from "lucide-react";
import { useEffect, useRef, useState, useTransition } from "react";
import { browseCatalog, loadSubgroup, searchSubgroups } from "@/lib/actions";
import { useI18n } from "./i18n-provider";

type Match = SupplierApi["SubgroupMatch"];
type Subgroup = SupplierApi["SupplierSubgroup"];
type BrowseNode = SupplierApi["SupplierCatalogNode"];

/** Where a subgroup sits, without the subgroup itself: "Building Materials › Cement & concrete". */
function SubgroupPath({ path }: { path: SupplierApi["CatalogNodeRef"][] }) {
  const { text } = useI18n();
  return <span className="text-xs text-stone-500">{path.slice(0, -1).map((node) => text(node.name)).join(" › ")}</span>;
}

/**
 * Browses category › group › subgroup. Opening a category or group lists what is under it; picking
 * a subgroup hands its id to `onPick`.
 */
function CatalogBrowser({ disabled, onPick }: { disabled: boolean; onPick: (subgroupId: string) => void }) {
  const { t, text } = useI18n();
  const [trail, setTrail] = useState<BrowseNode[]>([]);
  const [nodes, setNodes] = useState<BrowseNode[] | null>(null);
  const [loading, startLoad] = useTransition();

  const open = (next: BrowseNode[]): void =>
    startLoad(async () => {
      let trailTo = next;
      let children = await browseCatalog(next.at(-1)?.id);
      // A node that has gone since it was listed: start again from the top.
      if (!children) [trailTo, children] = [[], (await browseCatalog()) ?? []];
      setTrail(trailTo);
      setNodes(children);
    });

  // The categories, once, when the browser opens.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => open([]), []);

  return (
    <div className="overflow-hidden rounded-lg border border-stone-200 bg-white">
      <nav className="flex flex-wrap items-center gap-1 border-b border-stone-100 bg-stone-50 px-3 py-2 text-xs">
        <button type="button" onClick={() => open([])} className="text-brand-700 hover:underline">
          {t("subgroupPicker.top")}
        </button>
        {trail.map((node, i) => (
          <span key={node.id} className="flex items-center gap-1">
            <ChevronRight className="h-3 w-3 text-stone-400" />
            <button type="button" onClick={() => open(trail.slice(0, i + 1))} className="text-brand-700 hover:underline">
              {text(node.name)}
            </button>
          </span>
        ))}
      </nav>
      {loading && <p className="px-3 py-2 text-xs text-stone-500">{t("subgroupPicker.searching")}</p>}
      {nodes && nodes.length === 0 && !loading && <p className="px-3 py-2 text-sm text-stone-500">{t("subgroupPicker.empty")}</p>}
      {nodes && nodes.length > 0 && (
        <ul className="max-h-72 divide-y divide-stone-100 overflow-y-auto">
          {nodes.map((node) => (
            <li key={`${node.id}-${text(node.name)}`}>
              <button
                type="button"
                disabled={disabled || loading}
                onClick={() => (node.level === "subgroup" ? onPick(node.id) : open([...trail, node]))}
                className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left hover:bg-brand-50 disabled:opacity-60"
              >
                <span className={node.level === "subgroup" ? "font-medium" : undefined}>
                  {text(node.name)}
                  {node.fallback && <span className="ml-2 text-xs font-normal text-amber-700">{t("subgroupPicker.other")}</span>}
                </span>
                {node.level !== "subgroup" && <ChevronRight className="h-4 w-4 shrink-0 text-stone-400" />}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * Finds where a product belongs, by name in any language or by browsing the catalog, and loads that
 * subgroup's fields. The choice is sent as `subgroupId`.
 */
export function SubgroupPicker({ value, onChange }: { value: Subgroup | null; onChange: (subgroup: Subgroup | null) => void }) {
  const { t, text } = useI18n();
  const [query, setQuery] = useState("");
  const [matches, setMatches] = useState<Match[] | null>(null);
  const [browsing, setBrowsing] = useState(false);
  const [searching, startSearch] = useTransition();
  const [loading, startLoad] = useTransition();
  const [error, setError] = useState(false);
  const latest = useRef("");

  // Searches a moment after typing stops; an older answer arriving late is dropped.
  useEffect(() => {
    const search = query.trim();
    latest.current = search;
    if (search.length < 2) {
      setMatches(null);
      return;
    }
    const timer = setTimeout(() => {
      startSearch(async () => {
        const found = await searchSubgroups(search);
        if (latest.current === search) setMatches(found);
      });
    }, 250);
    return () => clearTimeout(timer);
  }, [query]);

  const choose = (subgroupId: string) => {
    setError(false);
    startLoad(async () => {
      const subgroup = await loadSubgroup(subgroupId);
      if (!subgroup) return setError(true);
      onChange(subgroup);
      setQuery("");
      setMatches(null);
      setBrowsing(false);
    });
  };

  if (value) {
    return (
      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-stone-200 bg-stone-50 px-3 py-2">
        <input type="hidden" name="subgroupId" value={value.id} />
        <div className="min-w-0 flex-1">
          <div className="font-medium">{text(value.name)}</div>
          <SubgroupPath path={value.path} />
        </div>
        <button type="button" onClick={() => onChange(null)} className={buttonClass("secondary", "sm")}>
          {t("subgroupPicker.change")}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <input type="hidden" name="subgroupId" value="" />
      <div className="flex flex-wrap gap-2">
        <div className="relative min-w-60 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
          {/* No name: typing a search is not a change to the product. */}
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                if (matches?.[0]) choose(matches[0].id);
              }
            }}
            placeholder={t("subgroupPicker.placeholder")}
            aria-label={t("field.subgroup")}
            className={`${inputClass} pl-9`}
          />
        </div>
        <button type="button" onClick={() => setBrowsing((open) => !open)} aria-expanded={browsing} className={buttonClass("secondary")}>
          <FolderTree className="h-4 w-4" /> {t("subgroupPicker.browse")}
        </button>
      </div>
      {(searching || loading) && <p className="text-xs text-stone-500">{t("subgroupPicker.searching")}</p>}
      {error && <p className="text-xs text-red-700">{t("subgroupPicker.gone")}</p>}
      {matches && matches.length === 0 && !searching && <p className="text-sm text-stone-500">{t("subgroupPicker.none")}</p>}
      {matches && matches.length > 0 && (
        <ul className="divide-y divide-stone-100 overflow-hidden rounded-lg border border-stone-200 bg-white">
          {matches.map((match) => (
            <li key={match.id}>
              <button type="button" disabled={loading} onClick={() => choose(match.id)} className="block w-full px-3 py-2 text-left hover:bg-brand-50 disabled:opacity-60">
                <span className="block font-medium">
                  {text(match.name)}
                  {match.fallback && <span className="ml-2 text-xs font-normal text-amber-700">{t("subgroupPicker.other")}</span>}
                </span>
                <SubgroupPath path={match.path} />
              </button>
            </li>
          ))}
        </ul>
      )}
      {browsing && <CatalogBrowser disabled={loading} onPick={choose} />}
    </div>
  );
}
