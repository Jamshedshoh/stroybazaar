import Image from "next/image";
import { ArrowRight, ClipboardList, ShieldCheck, Truck } from "lucide-react";
import Link from "next/link";
import { NodeCards } from "@/components/node-cards";
import { ProductCard } from "@/components/product-card";
import { SponsoredCarousel } from "@/components/sponsored";
import { CampaignSlide } from "@/components/sponsored-slide";
import { ButtonLink, Card } from "@stroybazaar/ui";
import { api, getSupplierNames, unwrap } from "@/lib/api";
import { iconMap, iconOf } from "@/lib/catalog";
import { getCityLabel } from "@/lib/city";
import { getI18n } from "@/lib/i18n";
import { recordViews, sponsoredHome } from "@/lib/sponsored";

export default async function HomePage() {
  const [client, { city, label }] = await Promise.all([api(), getCityLabel()]);
  const [i18n, home, categories, products, supplierNames, sponsored] = await Promise.all([
    getI18n(),
    unwrap(client.GET("/catalog/home", { params: { query: { city } } })),
    unwrap(client.GET("/catalog/nodes", { params: { query: { city } } })),
    unwrap(client.GET("/products", { params: { query: { city } } })),
    getSupplierNames(),
    sponsoredHome(city),
  ]);
  const { t } = i18n;
  recordViews([...sponsored.carousel.map((c) => c.bookingId), ...sponsored.deals.map((d) => d.bookingId)]);
  // Until moderators choose home cards, the categories stand in.
  const cards = home.length > 0 ? home : categories;
  const icons = iconMap(categories, home);

  return (
    <div className="space-y-8 sm:space-y-10">
      {/* The site's own slide first, then sponsored campaigns. */}
      <SponsoredCarousel slideLabel={t("sponsored.slide")}>
        <section className="store-hero">
          <Image src="/store/site.webp" alt="" width={1536} height={1024} preload unoptimized />
          <div className="relative max-w-[41rem] p-5 sm:p-8 lg:px-12 lg:py-10">
            <p className="flex items-center gap-2 text-sm font-medium text-stone-100">
              <Truck className="text-amber-400" size={19} />{t("home.delivery")} {label}
            </p>
            <h1 className="mt-4 text-[clamp(1.45rem,6.5vw,2.5rem)] leading-[1.09] font-bold tracking-[-.045em] sm:text-[clamp(1.85rem,4vw,3.25rem)]">
              {t("home.title")} <span className="block text-amber-400">{t("home.highlight")}</span>
            </h1>
            <p className="mt-4 max-w-[29rem] text-sm leading-relaxed text-stone-100 sm:w-4/5 sm:text-base">{t("home.subtitle")}</p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link className="shop-button primary" href="/catalog">{t("home.browse")}<ArrowRight size={18} /></Link>
              <Link className="shop-button ghost" href="/rfqs/new">{t("home.requestQuote")}</Link>
            </div>
          </div>
        </section>
        {sponsored.carousel.map((entry) => (
          <CampaignSlide key={entry.bookingId} entry={entry} i18n={i18n} />
        ))}
      </SponsoredCarousel>

      {cards.length > 0 && (
        <section>
          <div className="section-heading"><h2>{t("home.categories")}</h2><Link href="/catalog">{t("catalog.title")}<ArrowRight size={16} /></Link></div>
          <NodeCards nodes={cards} i18n={i18n} large={home.length === 0} />
        </section>
      )}

      {sponsored.deals.length > 0 && (
        <section>
          <h2 className="mb-4 text-lg font-semibold">{t("sponsored.dealsTitle")}</h2>
          <div className="grid grid-cols-2 gap-3 sm:gap-5 md:grid-cols-4">
            {sponsored.deals.map(({ bookingId, product }) => (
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
        </section>
      )}

      <section>
        <div className="section-heading">
          <h2 >{t("home.latest")}</h2>
          <Link href="/catalog" className="text-sm font-medium text-brand-700 hover:underline">
            {t("nav.catalog")} →
          </Link>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:gap-5 md:grid-cols-4">
          {!products.length && <p className="col-span-full">{t("catalog.empty")}</p>}
          {products.slice(0, 8).map((product) => (
            <ProductCard
              key={product.id}
              product={product}
              supplierName={supplierNames.get(product.supplierId)}
              icon={iconOf(product, icons)}
              i18n={i18n}
            />
          ))}
        </div>
      </section>

      <Card className="!border-amber-200 !bg-amber-50 p-6 sm:p-8">
        <h2 className="mb-6 text-lg font-semibold">{t("home.how.title")}</h2>
        <ol className="grid gap-6 sm:grid-cols-3">
          {[
            { icon: ClipboardList, text: t("home.how.step1") },
            { icon: ShieldCheck, text: t("home.how.step2") },
            { icon: Truck, text: t("home.how.step3") },
          ].map((step, index) => (
            <li key={index} className="flex gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-brand-50 text-brand-700">
                <step.icon className="h-5 w-5" />
              </span>
              <span className="pt-2 text-stone-700">{step.text}</span>
            </li>
          ))}
        </ol>
        <ButtonLink href="/rfqs/new" className="mt-6">
          {t("home.requestQuote")}
        </ButtonLink>
      </Card>
    </div>
  );
}
