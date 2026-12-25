import { redirect } from "next/navigation";

/** The flat categories gave way to the catalog tree. */
export default function CategoriesPage() {
  redirect("/admin/catalog");
}
