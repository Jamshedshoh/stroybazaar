import type { Api } from "@stroybazaar/api-client";
import type { Translator } from "@stroybazaar/shared";
import { ArrowUpRight, Store } from "lucide-react";
import Link from "next/link";
import type { WebDictionary } from "@/lib/dictionaries";
import { countUnit } from "@/lib/format";
import { CategoryIcon } from "./category-icon";

// Each cell in the studio artwork represents a category, never a supplier's actual photo.
const categories = ["cement", "rebar", "bricks", "tiles", "paint", "plumbing", "electrical", "timber", "tools"];

export function MaterialArt({ category, icon, className }: { category: string; icon?: string; className: string }) {
  const cell = categories.indexOf(category);
  if (cell < 0) return <CategoryIcon name={icon ?? ""} className={"aspect-square h-auto w-auto max-h-[45%] text-stone-400 " + className} />;
  return <span aria-hidden className={"block aspect-square bg-[url('/store/materials.webp')] bg-size-[300%_300%] mix-blend-multiply " + className}
    style={{ backgroundPosition: (cell % 3) * 50 + "% " + Math.floor(cell / 3) * 50 + "%" }} />;
}

export function ProductImage({ product, icon, className, alt, placeholder }: {
  product: Api["Product"];
  icon?: string;
  className: string;
  alt: string;
  placeholder: string;
}) {
  return (
    <div className={"relative grid place-items-center overflow-hidden bg-stone-100 " + className}>
      {product.image ? (
        <img src={product.image} alt={alt} className="absolute inset-0 size-full object-contain" />
      ) : (
        <>
          {product.categoryId === "tools" ? (
            <span aria-hidden className="absolute top-[45%] aspect-square h-[61%] -translate-y-1/2 bg-[url('/store/tools.webp')] bg-contain mix-blend-multiply sm:top-1/2" />
          ) : (
            <MaterialArt category={product.categoryId} icon={icon}
              className="absolute top-[44%] h-[64%] max-w-[85%] -translate-y-1/2 sm:top-1/2 sm:h-[67%]" />
          )}
          <span className="absolute inset-x-1 bottom-1 text-center text-[10px] text-stone-600 sm:bottom-2 sm:text-xs">{placeholder}</span>
        </>
      )}
    </div>
  );
}

export function ProductCard({ product, supplierName, categoryIcon, i18n }: {
  product: Api["Product"];
  supplierName?: string;
  categoryIcon?: string;
  i18n: Translator<WebDictionary>;
}) {
  const { t, text, money, number } = i18n;
  const unit = text(product.unit);
  const tier = product.wholesaleTiers.find((tier) => tier.pricePerUnit < product.price && tier.minQty <= product.stock);
  return (
    <Link href={"/products/" + product.id} className="shop-tile group flex min-w-0 flex-col overflow-hidden wrap-anywhere">
      <ProductImage product={product} icon={categoryIcon} placeholder={t("catalog.illustration")}
        alt={text(product.imageCaption)} className="aspect-[4/3]" />
      <div className="flex flex-1 flex-col gap-2 p-3 sm:p-4">
        <p className="text-xs text-stone-600">
          <span className="text-base font-bold tracking-tight text-stone-950 sm:text-xl">{money(product.price)}</span>{" "}
          {t("product.perUnit", { unit })}
        </p>
        <h3 className="text-sm leading-snug font-semibold group-hover:text-brand-700 sm:text-base">{text(product.name)}</h3>
        {supplierName && <p className="flex items-center gap-1.5 text-xs text-stone-600"><Store className="shrink-0" size={14} />{supplierName}</p>}
        {tier && <p className="text-xs font-medium text-amber-900">{t("product.fromQty", { qty: number(tier.minQty), unit: countUnit(unit, tier.minQty, i18n.locale, true) })} · {money(tier.pricePerUnit)}</p>}
        <div className="mt-auto flex items-center justify-between gap-1 pt-2">
          <span className={product.stock > 0 ? "text-xs font-medium text-emerald-800" : "text-xs text-red-700"}>
            {product.stock > 0 ? t("catalog.stock") : t("product.outOfStock")}
          </span>
          <ArrowUpRight className="size-7 rounded-full bg-amber-100 p-1 group-hover:bg-amber-400" aria-hidden />
        </div>
      </div>
    </Link>
  );
}
