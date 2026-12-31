"use client";

import { PasswordSettings as SharedPasswordSettings } from "@stroybazaar/ui";
import { changePassword } from "@/lib/actions";
import { useI18n } from "./i18n-provider";

/** Changing the password used with the phone and the email. */
export function PasswordSettings() {
  const { t } = useI18n();
  return <SharedPasswordSettings t={t} changePassword={changePassword} />;
}
