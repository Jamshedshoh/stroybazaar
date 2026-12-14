import { redirect } from "next/navigation";
import { homeFor, requireRole } from "@/lib/api";

export default async function Home() {
  const viewer = await requireRole(["admin", "buyer"]);
  redirect(homeFor(viewer.role));
}
