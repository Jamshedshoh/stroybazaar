import { byLetter, parseFilters, catalogQueryFromFields, pinFirst, readCatalogQuery, readLetter } from "@stroybazaar/shared";
import { Search } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { FiltersPanel } from "@/components/filters-panel";
import { LetterRow } from "@/components/letter-row";
import { NodeCards } from "@/components/node-cards";
import { ProductCard } from "@/components/product-card";
import { SponsoredCarousel } from "@/components/sponsored";
import { CampaignSlide } from "@/components/sponsored-slide";
import { buttonClass, EmptyState, inputClass, PageHeader } from "@stroybazaar/ui";
import { api, getSupplierNames, unwrap } from "@/lib/api";
import { catalogHref, iconMap, iconOf } from "@/lib/catalog";
import { getCity } from "@/lib/city";
import { recordViews, sponsoredCatalog } from "@/lib/sponsored";
import { getI18n } from "@/lib/i18n";

type Search = Record<string, string | string[] | undefined>;

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/** The node, its path and the levels under it; one request per page view. */
const loadNode = cache(async (nodeId: string) => {
  const [client, city] = await Promise.all([api(), getCity()]);
  const { data, response } = await client.GET("/catalog/nodes/{nodeId}", { params: { path: { nodeId }, query: { city } } });
  if (response.status === 404) notFound();
  if (!data) throw new Error(`Catalog node ${nodeId}: ${response.status}`);
  return data;
});

export async function generateMetadata({ params }: { params: Promise<{ nodeId: string }> }): Promise<Metadata> {
  const [page, { text }] = await Promise.all([loadNode((await params).nodeId), getI18n()]);
  return { title: text(page.node.name) };
}

/**
 * One level of the catalog: where it sits, the levels under it, and its products with filters.
 * The link carries the filters, so a filtered page can be shared; parts a link gets wrong are left out.
 */
export default async function CatalogNodePage({ params, searchParams }: { params: Promise<{ nodeId: string }>; searchParams: Promise<Search> }) {
  const [{ nodeId }, search] = await Promise.all([params, searchParams]);
  // The filters form sent without JavaScript: turn its fields into the canonical link.
  if (search.apply !== undefined) {
    const fields = Object.entries(search).flatMap(([name, value]) => (Array.isArray(value) ? value : [value ?? ""]).map((v) => [name, v] as [string, string]));
    redirect(catalogHref(nodeId, catalogQueryFromFields(fields)));
  }
  const query = readCatalogQuery({ filters: first(search.filters), priceMin: first(search.priceMin), priceMax: first(search.priceMax), q: first(search.q), letter: first(search.letter) });

  const page = await loadNode(nodeId);
  // A shortcut opens the node it points at, under that node's own address.
  if (page.node.id !== nodeId) redirect(catalogHref(page.node.id, query));

  const [client, city] = await Promise.all([api(), getCity()]);
  // The facets count what the list shows, so they take the price range too.
  const shared = { nodeId, filters: query.filters, city, search: query.q, priceMin: query.priceMin, priceMax: query.priceMax };
  const [i18n, facets, found, supplierNames, sponsored] = await Promise.all([
    getI18n(),
    unwrap(client.GET("/catalog/facets", { params: { query: shared } })),
    unwrap(client.GET("/products", { params: { query: shared } })),
    getSupplierNames(),
    sponsoredCatalog(nodeId, city),
  ]);
  const { t, text, locale } = i18n;
  // A letter of another language's row (an old link, or the language was changed) is left out.
  query.letter = readLetter(query.letter, locale);
  const products = byLetter(found, (product) => text(product.name), query.letter, locale);
  // Pinned products show only when the list has them (filters and search apply), moved to the top.
  const listed = pinFirst(products, sponsored.pinned);
  recordViews([...sponsored.banners.map((b) => b.bookingId), ...listed.map((l) => l.bookingId)]);
  const icons = iconMap([page.node], page.children);
  const filtered = Boolean(query.filters || query.priceMin !== undefined || query.priceMax !== undefined);
  const hasFilters = facets.facets.length > 0 || facets.more.length > 0 || facets.price !== null || filtered;
  const ancestors = page.path.slice(0, -1);

  return (
    <div className="space-y-6">
      <nav aria-label={t("catalog.breadcrumb")} className="flex flex-wrap items-center gap-1 text-sm text-stone-500">
        <Link href="/catalog" className="hover:text-brand-700 hover:underline">
          {t("catalog.title")}
        </Link>
        {ancestors.map((node) => (
          <span key={node.id} className="flex items-center gap-1">
            <span aria-hidden>›</span>
            <Link href={catalogHref(node.id)} className="hover:text-brand-700 hover:underline">
              {text(node.name)}
            </Link>
          </span>
        ))}
      </nav>

      <PageHeader title={text(page.node.name)} subtitle={t("catalog.results", { count: products.length })} />

      {sponsored.banners.length > 0 && (
        <SponsoredCarousel slideLabel={t("sponsored.slide")} className="rounded-xl">
          {sponsored.banners.map((entry) => (
            <CampaignSlide key={entry.bookingId} entry={entry} i18n={i18n} compact />
          ))}
        </SponsoredCarousel>
      )}

      {page.children.length > 0 && <NodeCards nodes={page.children} i18n={i18n} />}

      <div className={hasFilters ? "grid gap-8 lg:grid-cols-[240px_1fr]" : ""}>
        {hasFilters && (
          <aside>
            <FiltersPanel key={catalogHref(nodeId, query)} nodeId={nodeId} facets={facets} selection={parseFilters(query.filters)} query={query} />
          </aside>
        )}

        <div className="min-w-0 space-y-6">
          <form className="flex gap-2" action={catalogHref(nodeId)}>
            {query.filters && <input type="hidden" name="filters" value={query.filters} />}
            {query.priceMin !== undefined && <input type="hidden" name="priceMin" value={query.priceMin} />}
            {query.priceMax !== undefined && <input type="hidden" name="priceMax" value={query.priceMax} />}
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-stone-400" />
              <input name="q" defaultValue={query.q} placeholder={t("catalog.searchIn", { name: text(page.node.name) })} className={`${inputClass} pl-9`} />
            </div>
            {query.letter && <input type="hidden" name="letter" value={query.letter} />}
            <button className={buttonClass("secondary")}>{t("catalog.searchButton")}</button>
          </form>
          <LetterRow names={found.map((product) => text(product.name))} nodeId={nodeId} query={query} i18n={i18n} />

          {products.length === 0 ? (
            <EmptyState>
              {filtered ? t("catalog.emptyFiltered") : query.q || query.letter ? t("catalog.empty") : t("catalog.emptyNode")}
              {filtered && (
                <>
                  {" "}
                  <Link href={catalogHref(nodeId, { q: query.q, letter: query.letter })} className="text-brand-700 hover:underline">
                    {t("filters.clear")}
                  </Link>
                </>
              )}
            </EmptyState>
          ) : (
            <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
              {listed.map(({ item: product, bookingId }) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  supplierName={supplierNames.get(product.supplierId)}
                  icon={iconOf(product, icons)}
                  i18n={i18n}
                  sponsoredBookingId={bookingId}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
