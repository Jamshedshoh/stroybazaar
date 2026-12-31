import SwaggerParser from "@apidevtools/swagger-parser";
import type { OpenAPI } from "openapi-types";
import { expect, it } from "vitest";
import { http } from "./helpers";

it("serves a valid OpenAPI document and health", async () => {
  await http().get("/health").expect(200, { status: "ok", service: "delivery-api" });
  const res = await http().get("/openapi.json").expect(200);
  await expect(SwaggerParser.validate(res.body as OpenAPI.Document)).resolves.toBeTruthy();
});
