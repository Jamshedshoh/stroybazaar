import { materialArt } from "./material-art";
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
  placeholder,
}: {
  product: Api["Product"];
  icon?: Api["CatalogIcon"];
  className?: string;
  alt?: string;
  placeholder: string;
}) {
  const category = product.subgroupPath[0]?.id;
  const subgroup = product.subgroupId;
  const art = category === "tools" ? <span aria-hidden className="aspect-square h-[58%] bg-[url('/store/tools.webp')] bg-contain mix-blend-multiply" />
    : materialArt(subgroup ?? "", "h-[60%]") ?? materialArt(category ?? "", "h-[60%]");
  return (
    <div className={`relative grid place-items-center overflow-hidden bg-stone-100 text-stone-400 ${className ?? ""}`}>
      {product.image ? (
        // Supplier-hosted images can come from any domain, so next/image is not used.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={product.image} alt={alt} title={alt || undefined} className="absolute inset-0 h-full w-full object-contain" />
      ) : art && (!icon || icon.kind === "builtin") ? (
        <div className="absolute inset-0 grid place-items-center pb-4">{art}
          <span className="absolute inset-x-1 bottom-1 text-center text-[10px] text-stone-600 sm:bottom-2 sm:text-xs">{placeholder}</span>
        </div>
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
  const bestTier = product.wholesaleTiers.filter((tier) => tier.minQty <= product.stock && tier.pricePerUnit < product.price).at(-1);
  const className = "shop-tile group flex min-w-0 flex-col overflow-hidden wrap-anywhere";
  const body = (
    <>
      <div className="relative">
        <ProductImage
          placeholder={t("catalog.illustration")}
          product={product}
          icon={icon}
          alt={product.imageCaption ? text(product.imageCaption) : ""}
          className="aspect-[4/3]"
        />
        {sponsoredBookingId && <SponsoredLabel label={t("sponsored.label")} className="absolute top-2 left-2" />}
      </div>
      <div className="flex flex-1 flex-col gap-2 p-3 sm:p-4">
        <h3 className="text-sm font-semibold leading-snug sm:text-base group-hover:text-brand-700">{text(product.name)}</h3>
        {supplierName && <p className="text-xs text-stone-600">{supplierName}</p>}
        <div className="-order-1 flex flex-wrap items-end justify-between gap-2">
          <div>
            {product.deal && product.dealPrice !== null ? (
              <>
                <p>
                  <span className="text-base font-bold tracking-tight sm:text-xl text-red-700">{money(product.dealPrice)}</span>{" "}
                  <span className="text-xs text-stone-600 line-through">{money(product.price)}</span>{" "}
                  <span className="text-xs text-stone-600">{t("product.perUnit", { unit: text(product.unit) })}</span>
                </p>
                <p className="text-xs text-stone-500">{t("deal.until", { date: day(product.deal.endsOn) })}</p>
              </>
            ) : (
              <p>
                <span className="text-base font-bold tracking-tight sm:text-xl">{money(product.price)}</span>{" "}
                <span className="text-xs text-stone-600">{t("product.perUnit", { unit: text(product.unit) })}</span>
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-1 empty:hidden">
            <DealBadge product={product} i18n={i18n} />
            {bestTier && (
              <Badge tone="info">{t("product.wholesaleBadge", { percent: Math.round((1 - bestTier.pricePerUnit / product.price) * 100) })}</Badge>
            )}
          </div>
        </div>
        <p className={product.stock > 0 ? "mt-auto pt-2 text-xs font-medium text-emerald-800" : "mt-auto pt-2 text-xs text-red-700"}>{product.stock > 0 ? t("catalog.stock") : t("product.outOfStock")}</p>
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
