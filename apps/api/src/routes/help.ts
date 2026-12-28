import { HelpPage, loadHelpPage, type ApiRouter } from "@stroybazaar/server";

export function registerHelpRoutes(api: ApiRouter) {
  api.route({
    method: "get",
    path: "/help",
    tags: ["Help"],
    summary: "The buyers' Help page",
    description:
      "FAQs admins wrote for buyers, visible ones only and in order, with the Telegram links for buyers: the news channel, the buyers' group and the support account.",
    access: "public",
    response: { status: 200, description: "OK.", schema: HelpPage },
    handler: () => loadHelpPage("buyer"),
  });
}
