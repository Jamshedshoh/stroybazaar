import type { Admin, Api } from "@stroybazaar/api-client";
import type { Translator } from "@stroybazaar/shared";
import { Badge, CatalogIcon, cx, inputClass } from "@stroybazaar/ui";
import Link from "next/link";
import type { AdminDictionary } from "@/lib/dictionaries";
import { EmptyRow, Table, Td } from "./console-ui";

type I18n = Translator<AdminDictionary>;
type Language = "en" | "ru" | "tj";
const LANGUAGES = [
  ["ru", "field.nameRu"],
  ["tj", "field.nameTj"],
  ["en", "field.nameEn"],
] as const;

/**
 * Three inputs named `<name>.en|ru|tj`. A language flagged for review is outlined and gets a
 * "Checked" box, ticked by default, sent as `reviewed`.
 */
export function CatalogNameInputs({
  name,
  label,
  value,
  needsReview = [],
  t,
}: {
  name: string;
  label: string;
  value?: Api["LocalizedText"];
  needsReview?: Language[];
  t: I18n["t"];
}) {
  return (
    <fieldset className="space-y-2">
      <legend className="mb-1.5 text-sm font-medium text-stone-700">{label}</legend>
      <div className="grid gap-2 sm:grid-cols-3">
        {LANGUAGES.map(([lang, langLabel]) => {
          const flagged = needsReview.includes(lang);
          return (
            <div key={lang}>
              <label className="block">
                <span className="text-xs text-stone-500">{t(langLabel)}</span>
                <input
                  name={`${name}.${lang}`}
                  defaultValue={value?.[lang]}
                  required
                  maxLength={200}
                  className={cx(inputClass, flagged && "border-amber-400 ring-1 ring-amber-300")}
                />
              </label>
              {flagged && (
                <label className="mt-1 flex items-center gap-1.5 text-xs text-amber-800">
                  <input type="checkbox" name="reviewed" value={lang} defaultChecked />
                  {t("catalog.checked")}
                </label>
              )}
            </div>
          );
        })}
      </div>
    </fieldset>
  );
}

/** The badges that say how a node behaves for buyers. */
export function NodeFlags({ node, t }: { node: Admin["AdminNode"]; t: I18n["t"] }) {
  return (
    <span className="flex flex-wrap gap-1">
      {node.linkToId && <Badge tone="info">{t("catalog.flag.shortcut", { id: node.linkToId })}</Badge>}
      {node.hidden && <Badge tone="danger">{t("catalog.flag.hidden")}</Badge>}
      {node.passThrough && <Badge>{t("catalog.flag.passThrough")}</Badge>}
      {node.fallback && <Badge>{t("catalog.flag.fallback")}</Badge>}
      {node.showOnHome && <Badge tone="success">{t("catalog.flag.home")}</Badge>}
      {node.needsReview.length > 0 && <Badge tone="warning">{t("catalog.flag.review", { languages: node.needsReview.join(", ") })}</Badge>}
    </span>
  );
}

/** Root first; every element but the last links to its page. */
export function NodePath({ path, i18n, linkLast = false }: { path: Admin["AdminNodeRef"][]; i18n: I18n; linkLast?: boolean }) {
  return (
    <span className="flex flex-wrap items-center gap-1 text-sm text-stone-500">
      {path.map((ref, i) => (
        <span key={ref.id} className="flex items-center gap-1">
          {i > 0 && <span aria-hidden>›</span>}
          {i < path.length - 1 || linkLast ? (
            <Link href={`/admin/catalog/${ref.id}`} className="hover:text-stone-900 hover:underline">
              {i18n.text(ref.name)}
            </Link>
          ) : (
            <span className="text-stone-900">{i18n.text(ref.name)}</span>
          )}
        </span>
      ))}
    </span>
  );
}

export function NodeTable({
  nodes,
  paths,
  i18n,
  imageUrl,
}: {
  nodes: Admin["AdminNode"][];
  /** Shown under each name, for search results. */
  paths?: Admin["AdminNodeRef"][][];
  i18n: I18n;
  imageUrl: (mediaId: string) => string | undefined;
}) {
  const { t, text } = i18n;
  return (
    <Table head={["", t("field.name"), t("catalog.level"), t("catalog.children"), t("catalog.products"), ""]}>
      {nodes.length === 0 && <EmptyRow colSpan={6} t={t} />}
      {nodes.map((node, i) => (
        <tr key={node.id} className={cx(node.hidden && "bg-stone-50 text-stone-500")}>
          <Td className="w-10">
            <CatalogIcon icon={node.icon} imageUrl={imageUrl} className="h-5 w-5 text-stone-600" />
          </Td>
          <Td>
            <Link href={`/admin/catalog/${node.id}`} className="font-medium hover:underline">
              {text(node.name)}
            </Link>
            <code className="ml-2 text-xs text-stone-500">{node.id}</code>
            {paths?.[i] && (
              <div className="mt-0.5">
                <NodePath path={paths[i]!.slice(0, -1)} i18n={i18n} linkLast />
              </div>
            )}
          </Td>
          <Td className="whitespace-nowrap text-stone-600">{t(`level.${node.level}`)}</Td>
          <Td className="tabular-nums">{node.childCount}</Td>
          <Td className="tabular-nums">{node.productCount}</Td>
          <Td>
            <NodeFlags node={node} t={t} />
          </Td>
        </tr>
      ))}
    </Table>
  );
}
