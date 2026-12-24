import type { Admin } from "@stroybazaar/api-client";
import type { Translator } from "@stroybazaar/shared";
import { Badge } from "@stroybazaar/ui";
import Link from "next/link";
import type { AdminDictionary } from "@/lib/dictionaries";

type T = Translator<AdminDictionary>;

/** A user's roles, which combine freely: buyer, staff of any number of suppliers, moderator. */
export function UserBadges({ user, t }: { user: Admin["AdminUser"]; t: T["t"] }) {
  const none = !user.isBuyer && user.suppliers.length === 0 && user.role !== "admin";
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {user.isBuyer && <Badge tone="neutral">{t("users.buyer")}</Badge>}
      {user.suppliers.map((supplier) => (
        <Badge key={supplier.id} tone="info">
          {t("users.staffOf")}{" "}
          <Link href={`/admin/suppliers/${supplier.id}`} className="font-semibold hover:underline">
            {supplier.name}
          </Link>
        </Badge>
      ))}
      {user.role === "admin" && <Badge tone="warning">{t("users.moderator")}</Badge>}
      {!user.phoneVerified && <Badge tone="danger">{t("users.unverified")}</Badge>}
      {none && <span className="text-stone-400">—</span>}
    </div>
  );
}

/** "Dec 14, 2026, 4:52 PM · Supplier app", or "Never". */
export function LastLogin({ user, t, dateTime }: { user: Admin["AdminUser"]; t: T["t"]; dateTime: T["dateTime"] }) {
  if (!user.lastLoginAt) return <span className="text-stone-400">{t("users.never")}</span>;
  return (
    <>
      <span className="whitespace-nowrap">{dateTime(user.lastLoginAt)}</span>
      {user.lastLoginApp && <span className="block text-xs text-stone-500">{t(`users.app.${user.lastLoginApp}`)}</span>}
    </>
  );
}
