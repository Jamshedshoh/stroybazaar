import type { Api } from "@stroybazaar/api-client";
import type { Translator } from "@stroybazaar/shared";
import { Badge, CatalogIcon } from "@stroybazaar/ui";
import { Package } from "lucide-react";
import Link from "next/link";
import type { WebDictionary } from "@/lib/dictionaries";
import { sponsoredHref } from "@/lib/sponsored-href";
import { SponsoredLabel } from "./sponsored";

/**
 * `icon`: the product's catalog icon, drawn when it has no image. `alt`: the image's
 * moderator-approved caption in the reader's language, when it has one.
 */
export function ProductImage({
  product,
  icon,
  className,
  alt = "",
}: {
  product: Api["Product"];
  icon?: Api["CatalogIcon"];
  className?: string;
  alt?: string;
}) {
  return (
    <div className={`grid place-items-center overflow-hidden bg-stone-100 text-stone-400 ${className ?? ""}`}>
      {product.image ? (
        // Supplier-hosted images can come from any domain, so next/image is not used.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={product.image} alt={alt} title={alt || undefined} className="h-full w-full object-cover" />
      ) : icon ? (
        <CatalogIcon icon={icon} className="h-12 w-12" />
      ) : (
        <Package aria-hidden className="h-12 w-12" />
      )}
    </div>
  );
}

/** How much the deal takes off one unit, in percent (a fixed price shows its own percent). */
export function dealPercent(product: Api["Product"]) {
  if (!product.deal || product.dealPrice === null) return null;
  return product.deal.kind === "percent" && product.deal.percent ? product.deal.percent : Math.round((1 - product.dealPrice / product.price) * 100);
}

/** Red, and labelled "Deal", so it never reads as the blue wholesale badge. */
export function DealBadge({ product, i18n }: { product: Api["Product"]; i18n: Translator<WebDictionary> }) {
  const percent = dealPercent(product);
  if (percent === null) return null;
  return <Badge tone="danger">{i18n.t("deal.badge", { percent })}</Badge>;
}

export function ProductCard({
  product,
  supplierName,
  icon,
  i18n,
  sponsoredBookingId,
}: {
  product: Api["Product"];
  supplierName?: string;
  icon?: Api["CatalogIcon"];
  i18n: Translator<WebDictionary>;
  /** A sponsored place: labelled, and its link counts the click (a plain link, so prefetching never counts one). */
  sponsoredBookingId?: string | null;
}) {
  const { t, text, money, day } = i18n;
  const bestTier = product.wholesaleTiers.at(-1);
  const className = "group flex flex-col overflow-hidden rounded-xl border border-stone-200 bg-white transition hover:border-brand-500 hover:shadow-sm";
  const body = (
    <>
      <div className="relative">
        <ProductImage
          product={product}
          icon={icon}
          alt={product.imageCaption ? text(product.imageCaption) : ""}
          className="aspect-[4/3]"
        />
        {sponsoredBookingId && <SponsoredLabel label={t("sponsored.label")} className="absolute top-2 left-2" />}
      </div>
      <div className="flex flex-1 flex-col gap-1 p-4">
        <h3 className="font-medium leading-snug group-hover:text-brand-700">{text(product.name)}</h3>
        {supplierName && <p className="text-sm text-stone-500">{supplierName}</p>}
        <div className="mt-auto flex items-end justify-between gap-2 pt-3">
          <div>
            {product.deal && product.dealPrice !== null ? (
              <>
                <p>
                  <span className="text-lg font-semibold text-red-700">{money(product.dealPrice)}</span>{" "}
                  <span className="text-sm text-stone-500 line-through">{money(product.price)}</span>{" "}
                  <span className="text-sm text-stone-500">{t("product.perUnit", { unit: text(product.unit) })}</span>
                </p>
                <p className="text-xs text-stone-500">{t("deal.until", { date: day(product.deal.endsOn) })}</p>
              </>
            ) : (
              <p>
                <span className="text-lg font-semibold">{money(product.price)}</span>{" "}
                <span className="text-sm text-stone-500">{t("product.perUnit", { unit: text(product.unit) })}</span>
              </p>
            )}
          </div>
          <div className="flex flex-col items-end gap-1">
            <DealBadge product={product} i18n={i18n} />
            {bestTier && (
              <Badge tone="info">{t("product.wholesaleBadge", { percent: Math.round((1 - bestTier.pricePerUnit / product.price) * 100) })}</Badge>
            )}
          </div>
        </div>
      </div>
    </>
  );
  return sponsoredBookingId ? (
    <a href={sponsoredHref(sponsoredBookingId, `/products/${product.id}`)} className={className}>
      {body}
    </a>
  ) : (
    <Link href={`/products/${product.id}`} className={className}>
      {body}
    </Link>
  );
}
