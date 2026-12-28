import type { Admin } from "@stroybazaar/api-client";
import { paragraphs } from "@stroybazaar/shared";
import { Badge, Card, cx, Field, inputClass, PageHeader, SubmitButton } from "@stroybazaar/ui";
import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { LocalizedInputs } from "@/components/console-ui";
import {
  createFaqEntry,
  createFaqSection,
  deleteFaqEntry,
  deleteFaqSection,
  moveFaqEntry,
  moveFaqSection,
  saveHelpLinks,
  updateFaqEntry,
  updateFaqSection,
  type ActionState,
} from "@/lib/actions";
import { admin, unwrap } from "@/lib/api";
import { getI18n } from "@/lib/i18n";

type I18n = Awaited<ReturnType<typeof getI18n>>;
type Action = (prev: ActionState, form: FormData) => Promise<ActionState>;

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("help.title") };
}

const LINKS = ["newsUrl", "buyerGroupUrl", "supplierGroupUrl", "supportUrl"] as const;

/** Move up, move down and hide/show for one section or question: `id` names it as `idName` in the form. */
function RowButtons({
  idName,
  id,
  first,
  last,
  visible,
  move,
  update,
  t,
}: {
  idName: "sectionId" | "entryId";
  id: string;
  first: boolean;
  last: boolean;
  visible: boolean;
  move: Action;
  update: Action;
  t: I18n["t"];
}) {
  return (
    <>
      {(["up", "down"] as const).map((direction) => (
        <ActionForm key={direction} action={move} successMessage={false}>
          <input type="hidden" name={idName} value={id} />
          <input type="hidden" name="direction" value={direction} />
          <SubmitButton variant="ghost" size="sm" disabled={direction === "up" ? first : last}>
            <span aria-hidden>{direction === "up" ? "↑" : "↓"}</span>
            <span className="sr-only">{t(direction === "up" ? "help.moveUp" : "help.moveDown")}</span>
          </SubmitButton>
        </ActionForm>
      ))}
      <ActionForm action={update} successMessage={false}>
        <input type="hidden" name={idName} value={id} />
        <input type="hidden" name="visible" value={visible ? "false" : "true"} />
        <SubmitButton variant="secondary" size="sm">
          {t(visible ? "help.hide" : "help.show")}
        </SubmitButton>
      </ActionForm>
    </>
  );
}

function Entry({
  entry,
  first,
  last,
  i18n,
}: {
  entry: Admin["AdminFaqEntry"];
  first: boolean;
  last: boolean;
  i18n: I18n;
}) {
  const { t, text } = i18n;
  return (
    <li className="py-3">
      <div className="flex flex-wrap items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className={cx("font-medium", !entry.visible && "text-stone-500")}>
            {text(entry.question)} {!entry.visible && <Badge>{t("help.hidden")}</Badge>}
          </p>
          <p className="mt-0.5 line-clamp-2 text-sm text-stone-600">{paragraphs(text(entry.answer))[0]}</p>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          <RowButtons idName="entryId" id={entry.id} first={first} last={last} visible={entry.visible} move={moveFaqEntry} update={updateFaqEntry} t={t} />
          <ActionForm action={deleteFaqEntry} successMessage={false} confirmLabel={t("help.deleteYes")} className="space-y-2">
            <input type="hidden" name="entryId" value={entry.id} />
            <SubmitButton variant="danger" size="sm">
              {t("common.delete")}
            </SubmitButton>
          </ActionForm>
        </div>
      </div>
      <details className="mt-2">
        <summary className="cursor-pointer text-sm text-stone-600 hover:text-stone-900">{t("common.edit")}</summary>
        <ActionForm action={updateFaqEntry} className="mt-3 space-y-4">
          <input type="hidden" name="entryId" value={entry.id} />
          <LocalizedInputs name="question" label={t("help.question")} value={entry.question} t={t} />
          <LocalizedInputs name="answer" label={t("help.answer")} hint={t("help.answerHint")} value={entry.answer} t={t} multiline />
          <SubmitButton size="sm">{t("common.save")}</SubmitButton>
        </ActionForm>
      </details>
    </li>
  );
}

function Section({
  section,
  first,
  last,
  i18n,
}: {
  section: Admin["AdminFaqSection"];
  first: boolean;
  last: boolean;
  i18n: I18n;
}) {
  const { t, text } = i18n;
  return (
    <Card className="p-6">
      <div className="flex flex-wrap items-start gap-2">
        <h2 className={cx("min-w-0 flex-1 text-lg font-semibold", !section.visible && "text-stone-500")}>
          {text(section.title)} {!section.visible && <Badge>{t("help.hidden")}</Badge>}
        </h2>
        <div className="flex flex-wrap items-center gap-1">
          <RowButtons idName="sectionId" id={section.id} first={first} last={last} visible={section.visible} move={moveFaqSection} update={updateFaqSection} t={t} />
          <ActionForm action={deleteFaqSection} successMessage={false} confirmLabel={t("help.deleteYes")} className="space-y-2">
            <input type="hidden" name="sectionId" value={section.id} />
            <input type="hidden" name="entries" value={section.entries.length} />
            <SubmitButton variant="danger" size="sm">
              {t("common.delete")}
            </SubmitButton>
          </ActionForm>
        </div>
      </div>
      <details className="mt-2">
        <summary className="cursor-pointer text-sm text-stone-600 hover:text-stone-900">{t("common.edit")}</summary>
        <ActionForm action={updateFaqSection} className="mt-3 space-y-4">
          <input type="hidden" name="sectionId" value={section.id} />
          <LocalizedInputs name="title" label={t("help.sectionTitle")} value={section.title} t={t} />
          <SubmitButton size="sm">{t("common.save")}</SubmitButton>
        </ActionForm>
      </details>

      {section.entries.length ? (
        <ul className="mt-4 divide-y divide-stone-100 border-t border-stone-100">
          {section.entries.map((entry, i) => (
            <Entry key={entry.id} entry={entry} first={i === 0} last={i === section.entries.length - 1} i18n={i18n} />
          ))}
        </ul>
      ) : (
        <p className="mt-4 text-sm text-stone-500">{t("help.noEntries")}</p>
      )}

      <details className="mt-4 border-t border-stone-100 pt-4">
        <summary className="cursor-pointer text-sm font-medium text-stone-700 hover:text-stone-900">{t("help.addQuestion")}</summary>
        <ActionForm action={createFaqEntry} className="mt-3 space-y-4">
          <input type="hidden" name="sectionId" value={section.id} />
          <LocalizedInputs name="question" label={t("help.question")} t={t} />
          <LocalizedInputs name="answer" label={t("help.answer")} hint={t("help.answerHint")} t={t} multiline />
          <SubmitButton size="sm">{t("help.addQuestion")}</SubmitButton>
        </ActionForm>
      </details>
    </Card>
  );
}

export default async function HelpAdminPage({ searchParams }: { searchParams: Promise<{ audience?: string }> }) {
  const audience: Admin["HelpAudience"] = (await searchParams).audience === "supplier" ? "supplier" : "buyer";
  const api = await admin();
  const [i18n, { sections }, links] = await Promise.all([
    getI18n(),
    unwrap(api.GET("/help/sections", { params: { query: { audience } } })),
    unwrap(api.GET("/settings/help")),
  ]);
  const { t, dateTime } = i18n;
  const tabs = [
    { audience: "buyer", label: t("help.buyers") },
    { audience: "supplier", label: t("help.suppliers") },
  ] as const;

  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader title={t("help.title")} subtitle={t("help.intro")} />

      <Card className="p-6">
        <h2 className="mb-1 text-lg font-semibold">{t("help.links")}</h2>
        <p className="mb-5 text-sm text-stone-600">{t("help.linksIntro")}</p>
        <ActionForm action={saveHelpLinks} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            {LINKS.map((name) => (
              <Field key={name} label={t(`help.${name}`)} hint={t(`help.${name}Hint`)}>
                <input name={name} defaultValue={links[name] ?? ""} placeholder="https://t.me/…" inputMode="url" className={inputClass} />
              </Field>
            ))}
          </div>
          <SubmitButton>{t("common.save")}</SubmitButton>
        </ActionForm>
        {links.updatedAt && links.updatedBy && (
          <p className="mt-4 text-xs text-stone-500">
            {t("settings.updated", { when: dateTime(links.updatedAt), who: links.updatedBy.name ?? links.updatedBy.phone })}
          </p>
        )}
      </Card>

      <nav className="flex gap-1 border-b border-stone-200">
        {tabs.map((tab) => (
          <Link
            key={tab.audience}
            href={`/admin/help?audience=${tab.audience}`}
            aria-current={tab.audience === audience ? "page" : undefined}
            className={cx(
              "-mb-px border-b-2 px-3 py-2 text-sm font-medium",
              tab.audience === audience ? "border-brand-500 text-stone-900" : "border-transparent text-stone-500 hover:text-stone-900",
            )}
          >
            {tab.label}
          </Link>
        ))}
      </nav>

      {sections.length === 0 && <p className="text-sm text-stone-500">{t("help.empty")}</p>}
      {sections.map((section, i) => (
        <Section key={section.id} section={section} first={i === 0} last={i === sections.length - 1} i18n={i18n} />
      ))}

      <Card className="p-6">
        <h2 className="mb-4 text-lg font-semibold">{t("help.addSection")}</h2>
        <ActionForm action={createFaqSection} className="space-y-4">
          <input type="hidden" name="audience" value={audience} />
          <LocalizedInputs name="title" label={t("help.sectionTitle")} t={t} />
          <SubmitButton>{t("help.addSection")}</SubmitButton>
        </ActionForm>
      </Card>
    </div>
  );
}
