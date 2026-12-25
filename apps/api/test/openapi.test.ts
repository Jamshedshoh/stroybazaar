import SwaggerParser from "@apidevtools/swagger-parser";
import type { OpenAPI } from "openapi-types";
import { describe, expect, it } from "vitest";
import { http } from "./helpers";

describe("OpenAPI document", () => {
  it("is served at /openapi.json and is a valid OpenAPI 3.0 document", async () => {
    const res = await http().get("/openapi.json").expect(200);
    expect(res.body.openapi).toBe("3.0.3");
    await expect(SwaggerParser.validate(structuredClone(res.body) as OpenAPI.Document)).resolves.toBeTruthy();
  });

  it("documents every endpoint the mobile contract requires", async () => {
    const { body } = await http().get("/openapi.json").expect(200);
    const operations = Object.entries(body.paths as Record<string, object>).flatMap(([path, ops]) =>
      Object.keys(ops).map((method) => `${method.toUpperCase()} ${path}`),
    );
    expect(operations).toEqual(
      expect.arrayContaining([
        "GET /me",
        "GET /categories",
        "GET /products",
        "GET /products/{productId}",
        "GET /suppliers",
        "GET /suppliers/{supplierId}",
        "GET /suppliers/{supplierId}/reviews",
        "GET /rfqs",
        "POST /rfqs",
        "GET /rfqs/{rfqId}",
        "GET /rfqs/{rfqId}/quotes",
        "POST /rfqs/{rfqId}/quotes",
        "POST /rfqs/{rfqId}/award",
        "GET /orders",
        "POST /orders",
        "GET /orders/{orderId}",
        "PATCH /orders/{orderId}",
        "POST /orders/{orderId}/confirm-receipt",
        "POST /reviews",
        "POST /rfqs/{rfqId}/quotes/simulate",
      ]),
    );
  });

  it("documents 403 on supplier actions", async () => {
    const { body } = await http().get("/openapi.json").expect(200);
    const responses = (path: string, method: string) => Object.keys(body.paths[path][method].responses);
    expect(responses("/rfqs/{rfqId}/quotes", "post")).toContain("403");
    expect(responses("/orders/{orderId}", "patch")).toContain("403");
    expect(responses("/products", "post")).toContain("403");
    expect(responses("/products/{productId}", "patch")).toContain("403");
    expect(responses("/me/products", "get")).toContain("403");
    expect(responses("/reviews", "post")).toContain("403");
  });

  it("writes nullable unions and references so generated clients see the null", async () => {
    const { body } = await http().get("/openapi.json").expect(200);
    // A `{ nullable: true }` member of a union or an allOf is read by client generators as
    // "anything", so the null is lost; it belongs on the schema itself.
    const bareMembers: string[] = [];
    (function walk(node: unknown, at: string) {
      if (!node || typeof node !== "object") return;
      for (const [key, value] of Object.entries(node)) {
        const bare = (m: unknown) => !!m && typeof m === "object" && (m as { nullable?: boolean }).nullable === true && !("$ref" in m) && !("type" in m);
        if (["oneOf", "anyOf", "allOf"].includes(key) && Array.isArray(value) && value.some(bare)) bareMembers.push(`${at}.${key}`);
        walk(value, `${at}.${key}`);
      }
    })(body, "");
    expect(bareMembers).toEqual([]);
    expect(body.components.schemas.Product.properties.imageCaption).toMatchObject({ nullable: true, allOf: [{ $ref: "#/components/schemas/LocalizedText" }] });
    expect(body.components.schemas.CatalogIcon).toMatchObject({
      nullable: true,
      oneOf: [expect.objectContaining({ required: ["kind", "name"] }), expect.objectContaining({ required: ["kind", "url"] })],
    });
  });

  it("marks public endpoints as not needing a token", async () => {
    const { body } = await http().get("/openapi.json").expect(200);
    expect(body.paths["/products"].get.security).toEqual([]);
    expect(body.paths["/orders"].get.security).toEqual([{ bearerAuth: [] }]);
  });

  it("serves YAML and Swagger UI", async () => {
    const yaml = await http().get("/openapi.yaml").expect(200);
    expect(yaml.text).toContain("openapi: 3.0.3");
    const docs = await http().get("/docs/").expect(200);
    expect(docs.text).toContain("swagger-ui");
  });
});
