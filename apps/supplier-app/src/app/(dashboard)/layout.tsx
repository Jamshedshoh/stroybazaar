import { Shell } from "@/components/shell";
import { requireSupplier } from "@/lib/api";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const me = await requireSupplier();
  return <Shell me={me}>{children}</Shell>;
}
