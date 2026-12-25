import { prisma } from "@stroybazaar/db";
import {
  loadAuthSettings,
  loadCatalogSettings,
  saveAuthSettings,
  saveCatalogSettings,
  type ApiRouter,
  type AuthSettingsValues,
  type CatalogSettingsValues,
} from "@stroybazaar/server";
import * as S from "../schemas";

/** The switches plus what admins need to decide: who changed them, and how many phones are unverified. */
async function describeSettings(settings: AuthSettingsValues) {
  const [updatedBy, unverifiedUsers] = await Promise.all([
    settings.updatedById
      ? prisma.user.findUnique({ where: { id: settings.updatedById }, select: { id: true, name: true, phone: true } })
      : null,
    prisma.user.count({ where: { phoneVerifiedAt: null } }),
  ]);
  return {
    signUpCode: settings.signUpCode,
    signInCode: settings.signInCode,
    updatedAt: settings.updatedAt?.toISOString() ?? null,
    updatedBy,
    unverifiedUsers,
    // auth-api has only the console sender until an SMS provider is plugged in and SMS_PROVIDER set.
    smsDelivery: process.env.SMS_PROVIDER ? ("provider" as const) : ("log" as const),
  };
}

async function describeCatalogSettings(settings: CatalogSettingsValues) {
  return {
    showEmptyBranches: settings.showEmptyBranches,
    updatedAt: settings.updatedAt?.toISOString() ?? null,
    updatedBy: settings.updatedById
      ? await prisma.user.findUnique({ where: { id: settings.updatedById }, select: { id: true, name: true, phone: true } })
      : null,
  };
}

export function registerSettingsRoutes(api: ApiRouter) {
  api.route({
    method: "get",
    path: "/settings/catalog",
    tags: ["Settings"],
    summary: "Catalog switches",
    description: "Whether buyers see catalog branches with nothing listed in their city. api reads it on every request.",
    access: ["admin"],
    response: { status: 200, description: "OK.", schema: S.CatalogSettings },
    handler: async () => describeCatalogSettings(await loadCatalogSettings()),
  });

  api.route({
    method: "put",
    path: "/settings/catalog",
    tags: ["Settings"],
    summary: "Change the catalog switches",
    description: "Takes effect at once on the website and in the apps. Records the admin who changed them.",
    access: ["admin"],
    body: S.UpdateCatalogSettings,
    response: { status: 200, description: "Saved.", schema: S.CatalogSettings },
    handler: async ({ user, body }) => {
      const saved = await saveCatalogSettings(body, user.id);
      console.info(`[admin] catalog settings showEmptyBranches=${body.showEmptyBranches} by=${user.id}`);
      return describeCatalogSettings(saved);
    },
  });

  api.route({
    method: "get",
    path: "/settings/auth",
    tags: ["Settings"],
    summary: "Sign-in switches",
    description: "Whether phone sign-up and phone sign-in need an SMS code. auth-api reads them on every request.",
    access: ["admin"],
    response: { status: 200, description: "OK.", schema: S.AuthSettings },
    handler: async () => describeSettings(await loadAuthSettings()),
  });

  api.route({
    method: "put",
    path: "/settings/auth",
    tags: ["Settings"],
    summary: "Change the sign-in switches",
    description: "Takes effect at once for every app. Records the admin who changed them.",
    access: ["admin"],
    body: S.UpdateAuthSettings,
    response: { status: 200, description: "Saved.", schema: S.AuthSettings },
    handler: async ({ user, body }) => {
      const saved = await saveAuthSettings(body, user.id);
      console.info(`[admin] auth settings signUpCode=${body.signUpCode} signInCode=${body.signInCode} by=${user.id}`);
      return describeSettings(saved);
    },
  });
}
