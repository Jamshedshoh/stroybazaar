import type { Admin } from "@stroybazaar/api-client";
import { Field, inputClass, PageHeader } from "@stroybazaar/ui";
import type { Metadata } from "next";
import Link from "next/link";
import { EmptyRow, FilterBar, FilterSelect, Pagination, Table, Td } from "@/components/console-ui";
import { LastLogin, UserBadges } from "@/components/user-badges";
import { admin, unwrap } from "@/lib/api";
import { getI18n } from "@/lib/i18n";

const TYPES: Admin["UserType"][] = ["buyer", "staff", "moderator"];
const SORTS: Admin["UserSort"][] = ["registered", "lastLogin"];

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("users.title") };
}

export default async function UsersPage({
  searchParams,
}: {
  searchParams: Promise<{ type?: string; supplierId?: string; sort?: string; phone?: string; phoneVerified?: string; page?: string }>;
}) {
  const query = await searchParams;
  const type = TYPES.find((value) => value === query.type);
  const sort = SORTS.find((value) => value === query.sort) ?? "registered";
  const supplierId = query.supplierId || undefined;
  const phone = query.phone || undefined;
  const phoneVerified = query.phoneVerified === "true" || query.phoneVerified === "false" ? query.phoneVerified : undefined;
  const page = Math.max(1, Number(query.page) || 1);
  const client = await admin();
  const [{ t, date, dateTime }, users, suppliers] = await Promise.all([
    getI18n(),
    unwrap(client.GET("/users", { params: { query: { type, supplierId, sort, phone, phoneVerified, page, pageSize: 20 } } })),
    unwrap(client.GET("/suppliers", { params: { query: { pageSize: 100 } } })),
  ]);

  return (
    <>
      <PageHeader title={t("users.title")} />
      <FilterBar t={t}>
        <Field label={t("users.phoneFilter")}>
          <input name="phone" defaultValue={phone} placeholder="+99292" className={inputClass} />
        </Field>
        <FilterSelect
          label={t("users.type")}
          name="type"
          value={type}
          allLabel={t("common.all")}
          options={TYPES.map((value) => ({ value, label: t(`users.type.${value}`) }))}
        />
        <FilterSelect
          label={t("field.supplier")}
          name="supplierId"
          value={supplierId}
          allLabel={t("common.all")}
          options={suppliers.items.map((s) => ({ value: s.id, label: s.name }))}
        />
        <FilterSelect
          label={t("users.phoneVerified")}
          name="phoneVerified"
          value={phoneVerified}
          allLabel={t("common.all")}
          options={(["false", "true"] as const).map((value) => ({ value, label: t(`users.phoneVerified.${value}`) }))}
        />
        <Field label={t("users.sort")}>
          <select name="sort" defaultValue={sort} className={inputClass}>
            {SORTS.map((value) => (
              <option key={value} value={value}>
                {t(`users.sort.${value}`)}
              </option>
            ))}
          </select>
        </Field>
      </FilterBar>
      <Table head={[t("users.user"), t("users.registered"), t("users.lastLogin"), t("users.roles")]}>
        {users.items.length === 0 && <EmptyRow colSpan={4} t={t} />}
        {users.items.map((user) => (
          <tr key={user.id}>
            <Td>
              <Link href={`/admin/users/${user.id}`} className="font-medium whitespace-nowrap hover:underline">
                {user.phone}
              </Link>
              {user.name && <span className="block text-xs text-stone-500">{user.name}</span>}
            </Td>
            <Td className="whitespace-nowrap text-stone-500">{date(user.createdAt)}</Td>
            <Td>
              <LastLogin user={user} t={t} dateTime={dateTime} />
            </Td>
            <Td>
              <UserBadges user={user} t={t} />
            </Td>
          </tr>
        ))}
      </Table>
      <Pagination
        page={users.page}
        pageSize={users.pageSize}
        total={users.total}
        path="/admin/users"
        query={{ type, supplierId, sort, phone, phoneVerified }}
        t={t}
      />
    </>
  );
}
