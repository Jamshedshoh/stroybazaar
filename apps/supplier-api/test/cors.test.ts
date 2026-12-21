import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";

const allowed = async (origin: string) => {
  const res = await request(createApp()).get("/health").set("Origin", origin);
  return res.headers["access-control-allow-origin"];
};

describe("CORS", () => {
  const saved = process.env.SUPPLIER_APP_ORIGIN;
  afterEach(() => {
    if (saved === undefined) delete process.env.SUPPLIER_APP_ORIGIN;
    else process.env.SUPPLIER_APP_ORIGIN = saved;
  });

  it("allows the supplier website and the supplier mobile app's web build by default", async () => {
    delete process.env.SUPPLIER_APP_ORIGIN;
    expect(await allowed("http://localhost:3002")).toBe("http://localhost:3002");
    expect(await allowed("http://localhost:8082")).toBe("http://localhost:8082");
    expect(await allowed("http://evil.test")).toBeUndefined();
  });

  it("takes a comma-separated list of origins", async () => {
    process.env.SUPPLIER_APP_ORIGIN = "http://localhost:3002,http://localhost:8082";
    expect(await allowed("http://localhost:8082")).toBe("http://localhost:8082");
    expect(await allowed("http://localhost:3002")).toBe("http://localhost:3002");
  });

  it("still takes a single origin", async () => {
    process.env.SUPPLIER_APP_ORIGIN = "https://supplier.example";
    expect(await allowed("https://supplier.example")).toBe("https://supplier.example");
    expect(await allowed("http://localhost:3002")).toBeUndefined();
  });
});
