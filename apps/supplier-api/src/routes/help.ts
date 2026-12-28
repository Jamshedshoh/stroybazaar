import { HelpPage, loadHelpPage, type ApiRouter } from "@stroybazaar/server";
import { activeSupplierId, SupplierHeader } from "../supplier";

export function registerHelpRoutes(api: ApiRouter) {
  api.route({
    method: "get",
    path: "/help",
    tags: ["Help"],
    summary: "The suppliers' Help page",
    description:
      "FAQs admins wrote for suppliers, visible ones only and in order, with the Telegram links for suppliers: the news channel, the suppliers' group and the support account. For supplier staff only; staff of several suppliers need not choose one.",
    access: "authenticated",
    headers: SupplierHeader,
    response: { status: 200, description: "OK.", schema: HelpPage },
    errors: [403],
    handler: ({ user, headers }) => {
      // Refuses accounts with no supplier (403 NO_SUPPLIER): the suppliers' group link is for staff.
      activeSupplierId(user, headers);
      return loadHelpPage("supplier");
    },
  });
}
