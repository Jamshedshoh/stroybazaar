import { ClipboardList, ShieldCheck, Truck } from "lucide-react";
import Link from "next/link";
import { NodeCards } from "@/components/node-cards";
import { ProductCard } from "@/components/product-card";
import { SponsoredCarousel } from "@/components/sponsored";
import { CampaignSlide } from "@/components/sponsored-slide";
import { ButtonLink, Card } from "@stroybazaar/ui";
import { api, getSupplierNames, unwrap } from "@/lib/api";
import { iconMap, iconOf } from "@/lib/catalog";
import { getCity } from "@/lib/city";
import { getI18n } from "@/lib/i18n";
import { recordViews, sponsoredHome } from "@/lib/sponsored";

export default async function HomePage() {
  const [client, city] = await Promise.all([api(), getCity()]);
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
    <div className="space-y-12">
      {/* The site's own slide first, then sponsored campaigns. */}
      <SponsoredCarousel slideLabel={t("sponsored.slide")}>
        <section className="bg-stone-900 px-6 py-12 text-white sm:px-10">
          <div className="max-w-2xl space-y-4">
            <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{t("home.title")}</h1>
            <p className="text-stone-300">{t("home.subtitle")}</p>
            <div className="flex flex-wrap gap-3 pt-2">
              <ButtonLink href="/catalog">{t("home.browse")}</ButtonLink>
              <ButtonLink href="/rfqs/new" variant="secondary">
                {t("home.requestQuote")}
              </ButtonLink>
            </div>
          </div>
        </section>
        {sponsored.carousel.map((entry) => (
          <CampaignSlide key={entry.bookingId} entry={entry} i18n={i18n} />
        ))}
      </SponsoredCarousel>

      {cards.length > 0 && (
        <section>
          <h2 className="mb-4 text-lg font-semibold">{t("home.categories")}</h2>
          <NodeCards nodes={cards} i18n={i18n} large={home.length === 0} />
        </section>
      )}

      {sponsored.deals.length > 0 && (
        <section>
          <h2 className="mb-4 text-lg font-semibold">{t("sponsored.dealsTitle")}</h2>
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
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
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold">{t("home.latest")}</h2>
          <Link href="/catalog" className="text-sm font-medium text-brand-700 hover:underline">
            {t("nav.catalog")} →
          </Link>
        </div>
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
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

      <Card className="p-6 sm:p-8">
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
