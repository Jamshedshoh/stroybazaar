import { loadAuthSettings, type ApiRouter } from "@stroybazaar/server";
import * as S from "../schemas";

/** Which countries' numbers can sign up and sign in: the phone fields offer these. */
export function registerCountryRoutes(api: ApiRouter) {
  api.route({
    method: "get",
    path: "/auth/countries",
    tags: ["Auth"],
    summary: "The countries whose phone numbers can sign up and sign in",
    description:
      "Chosen by admins (admin Settings); Tajikistan is always one. Numbers from other countries get 403 `COUNTRY_NOT_ALLOWED` at every sign-in step. Names and codes are in packages/shared countries.ts.",
    access: "public",
    response: { status: 200, description: "The allowed countries.", schema: S.SignInCountries },
    handler: async () => ({ countries: (await loadAuthSettings()).countries }),
  });
}
