import { Assistant } from "@/components/assistant/assistant";
import { Shell } from "@/components/shell";
import { requireSupplier } from "@/lib/api";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const me = await requireSupplier();
  return (
    // Another supplier is another chat.
    <Assistant key={me.supplier.id} supplierId={me.supplier.id}>
      <Shell me={me}>{children}</Shell>
    </Assistant>
  );
}
