import { ApiRequestError, type Admin } from "@stroybazaar/api-client";
import { Alert, buttonClass, Card, Field, inputClass, PageHeader, SubmitButton } from "@stroybazaar/ui";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { CatalogNameInputs, NodeFlags, NodePath, NodeTable } from "@/components/catalog-ui";
import { IconPicker } from "@/components/icon-picker";
import { createNode, deleteNode, moveNode, saveNode } from "@/lib/actions";
import { admin, unwrap } from "@/lib/api";
import { libraryImages } from "@/lib/catalog";
import type { AdminDictionary } from "@/lib/dictionaries";
import { getI18n } from "@/lib/i18n";

type Level = Admin["CatalogLevel"];
const LEVELS: Level[] = ["department", "category", "group", "subgroup", "productType"];
const below = (level: Level) => LEVELS[LEVELS.indexOf(level) + 1];
const above = (level: Level) => LEVELS[LEVELS.indexOf(level) - 1];

async function loadNode(nodeId: string) {
  return unwrap((await admin()).GET("/catalog/nodes/{nodeId}", { params: { path: { nodeId } } })).catch((error: unknown) => {
    if (error instanceof ApiRequestError && error.status === 404) notFound();
    throw error;
  });
}

export async function generateMetadata({ params }: { params: Promise<{ nodeId: string }> }): Promise<Metadata> {
  const [{ text }, page] = await Promise.all([getI18n(), loadNode((await params).nodeId)]);
  return { title: text(page.node.name) };
}

export default async function CatalogNodePage({ params }: { params: Promise<{ nodeId: string }> }) {
  const { nodeId } = await params;
  const [i18n, { node, path, children }, library] = await Promise.all([getI18n(), loadNode(nodeId), libraryImages()]);
  const { t, text } = i18n;
  const childLevel = below(node.level);
  const parentLevel = above(node.level);
  const parentId = path.at(-2)?.id ?? "";
  const canDelete = !node.imported && node.childCount === 0 && node.productCount === 0;

  const flag = (name: "hidden" | "showOnHome" | "passThrough" | "fallback", label: keyof AdminDictionary, hint: keyof AdminDictionary) => (
    <label className="flex items-start gap-2 text-sm">
      <input type="hidden" name={`${name}.shown`} value="1" />
      <input type="checkbox" name={name} defaultChecked={node[name]} className="mt-0.5" />
      <span>
        <span className="font-medium">{t(label)}</span>
        <span className="block text-xs text-stone-500">{t(hint)}</span>
      </span>
    </label>
  );

  return (
    <div className="max-w-5xl space-y-6">
      <div className="space-y-2">
        <span className="flex flex-wrap items-center gap-1 text-sm text-stone-500">
          <Link href="/admin/catalog" className="hover:text-stone-900 hover:underline">
            {t("catalog.title")}
          </Link>
          <span aria-hidden>›</span>
          <NodePath path={path} i18n={i18n} />
        </span>
        <PageHeader
          title={text(node.name)}
          subtitle={`${t(`level.${node.level}`)} · ${node.id} · ${t("catalog.productCount", { n: node.productCount })}`}
          action={
            <div className="flex flex-wrap items-center gap-2">
              <NodeFlags node={node} t={t} />
              {node.level === "productType" && !node.linkToId && (
                <Link href={`/admin/catalog/${node.id}/labels`} className={buttonClass("secondary", "sm")}>
                  {t("typeLabels.title")}
                </Link>
              )}
            </div>
          }
        />
      </div>

      {node.linkToId && (
        <Alert tone="warning">
          {t("catalog.shortcutTo")}{" "}
          <Link href={`/admin/catalog/${node.linkToId}`} className="font-medium underline">
            {node.linkToId}
          </Link>
        </Alert>
      )}

      <Card className="p-6">
        <h2 className="mb-4 font-semibold">{t("catalog.edit")}</h2>
        <ActionForm action={saveNode} className="space-y-4">
          <input type="hidden" name="nodeId" value={node.id} />
          <CatalogNameInputs name="name" label={t("field.name")} value={node.name} needsReview={node.needsReview} t={t} />
          <IconPicker current={node.icon} library={library} t={t} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t("field.sortOrder")}>
              <input name="sortOrder" type="number" defaultValue={node.sortOrder} className={inputClass} />
            </Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {flag("hidden", "catalog.hidden", "catalog.hiddenHint")}
            {flag("showOnHome", "catalog.showOnHome", "catalog.showOnHomeHint")}
            {["category", "group", "subgroup"].includes(node.level) && flag("passThrough", "catalog.passThrough", "catalog.passThroughHint")}
            {node.level === "productType" && flag("fallback", "catalog.fallback", "catalog.fallbackHint")}
          </div>
          <SubmitButton>{t("common.save")}</SubmitButton>
        </ActionForm>
      </Card>

      {childLevel && !node.linkToId && (
        <section className="space-y-3">
          <h2 className="font-semibold">{t(`levels.${childLevel}`)}</h2>
          <NodeTable nodes={children} i18n={i18n} imageUrl={library.urlOf} />
          <Card className="p-6">
            <h3 className="mb-4 font-semibold">{t("catalog.addChild", { level: t(`level.${childLevel}`).toLowerCase() })}</h3>
            <ActionForm action={createNode} className="space-y-4">
              <input type="hidden" name="parentId" value={node.id} />
              <input type="hidden" name="level" value={childLevel} />
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label={t("field.slug")} hint={t("catalog.keyHint")}>
                  <input name="id" required pattern="[a-z0-9]+(-[a-z0-9]+)*" className={inputClass} />
                </Field>
                <Field label={t("catalog.linkTo")} hint={t("catalog.linkToHint")}>
                  <input name="linkToId" pattern="[a-z0-9]+(-[a-z0-9]+)*" className={inputClass} />
                </Field>
              </div>
              <CatalogNameInputs name="name" label={t("field.name")} t={t} />
              <SubmitButton>{t("common.create")}</SubmitButton>
            </ActionForm>
          </Card>
        </section>
      )}

      {parentLevel && (
        <Card className="p-6">
          <h2 className="mb-1 font-semibold">{t("catalog.move")}</h2>
          <p className="mb-4 text-sm text-stone-500">{t("catalog.moveHint", { level: t(`level.${parentLevel}`).toLowerCase() })}</p>
          <ActionForm action={moveNode} className="flex flex-wrap items-end gap-3">
            <input type="hidden" name="nodeId" value={node.id} />
            <Field label={t("catalog.newParent")}>
              <input name="parentId" required defaultValue={parentId} pattern="[a-z0-9]+(-[a-z0-9]+)*" className={`${inputClass} w-72`} />
            </Field>
            <SubmitButton variant="secondary">{t("catalog.moveButton")}</SubmitButton>
          </ActionForm>
        </Card>
      )}

      <Card className="p-6">
        <h2 className="mb-1 font-semibold">{t("common.delete")}</h2>
        {canDelete ? (
          <ActionForm action={deleteNode} className="space-y-3" successMessage={false}>
            <input type="hidden" name="nodeId" value={node.id} />
            <input type="hidden" name="parentId" value={parentId} />
            <p className="text-sm text-stone-500">{t("catalog.deleteHint")}</p>
            <SubmitButton variant="danger" size="sm">
              {t("common.delete")}
            </SubmitButton>
          </ActionForm>
        ) : (
          <p className="text-sm text-stone-500">{t(node.imported ? "catalog.cantDeleteImported" : "catalog.cantDeleteUsed")}</p>
        )}
      </Card>
    </div>
  );
}
