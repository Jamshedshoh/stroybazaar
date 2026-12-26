import Link from "next/link";
import { notFound } from "next/navigation";
import { ButtonLink, Card } from "@stroybazaar/ui";
import { ReviewForm } from "@/components/order-actions";
import { api, requireViewer, unwrap } from "@/lib/api";
import { getI18n } from "@/lib/i18n";

export async function generateMetadata() {
  return { title: (await getI18n()).t("orders.review.leave") };
}

export default async function SupplierReviewPage({ params }: { params: Promise<{ supplierId: string }> }) {
  const { supplierId } = await params;
  await requireViewer(`/suppliers/${supplierId}/review`);
  const client = await api();
  const [{ data: supplier }, orders, { t, text, date }] = await Promise.all([
    client.GET("/suppliers/{supplierId}", { params: { path: { supplierId } } }),
    unwrap(client.GET("/orders", { params: { query: { status: "confirmed_receipt" } } })),
    getI18n(),
  ]);
  if (!supplier) notFound();

  const received = orders.filter((order) => order.supplierId === supplierId);
  const eligible = received.filter((order) => order.canReview);
  const reviewedAll = received.length > 0 && received.every((order) => order.hasReview);

  return (
    <div className="mx-auto max-w-xl space-y-4">
      <Link href={`/suppliers/${supplierId}`} className="text-sm text-stone-600 hover:underline">
        ← {supplier.name}
      </Link>
      <h1 className="text-2xl font-semibold tracking-tight">{t("orders.review.leave")}</h1>
      {eligible.length ? (
        <ReviewForm
          supplierId={supplierId}
          supplierName={supplier.name}
          orders={eligible.map((order) => ({
            id: order.id,
            dateLabel: date(order.createdAt),
            products: order.lines.map((line) => text(line.productName)),
          }))}
        />
      ) : (
        <Card className="space-y-4 p-5">
          <p className="text-stone-700">{t(reviewedAll ? "orders.review.allDone" : "orders.review.empty")}</p>
          <ButtonLink href="/orders">{t("orders.title")}</ButtonLink>
        </Card>
      )}
    </div>
  );
}
