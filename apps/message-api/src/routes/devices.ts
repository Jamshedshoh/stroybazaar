import { notFound, type ApiRouter } from "@stroybazaar/server";
import { forgetDevice, recordDevice } from "../devices";
import * as S from "../schemas";

export function registerDeviceRoutes(api: ApiRouter) {
  api.route({
    method: "post",
    path: "/devices",
    tags: ["Devices"],
    summary: "Record this phone for push",
    description: [
      "The buyer and supplier apps call this after every sign-in (and when the push address changes), with the user's sign-in token. The device id is made by the app once and kept on the phone.",
      "",
      "A phone belongs to whoever signed in on it last. Pushes reach it until that account's sessions are all ended (logout everywhere, a password change or reset); signing in again records it anew.",
    ].join("\n"),
    access: "authenticated",
    body: S.RecordDeviceRequest,
    response: { status: 200, description: "Recorded.", schema: S.RecordDeviceResult },
    handler: async ({ user, body }) => {
      await recordDevice(user!, body);
      return { deviceId: body.deviceId };
    },
  });

  api.route({
    method: "delete",
    path: "/devices/{deviceId}",
    tags: ["Devices"],
    summary: "Forget this phone",
    description: "The apps call this when the user signs out on the phone, before dropping the sign-in token.",
    access: "authenticated",
    params: S.DeviceParams,
    response: { status: 204, description: "Forgotten." },
    errors: [404],
    handler: async ({ user, params }) => {
      if (!(await forgetDevice(user!.id, params.deviceId))) throw notFound("Device");
    },
  });
}
