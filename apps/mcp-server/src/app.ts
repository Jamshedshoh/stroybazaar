import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import express, { type ErrorRequestHandler } from "express";
import { createReader } from "./supplier-api";
import { createToolServer } from "./tools";

export interface AppOptions {
  /** supplier-api with `/v1`; SUPPLIER_API_URL when left out. */
  supplierApiUrl?: string;
}

const failed = (code: number, message: string) => ({ jsonrpc: "2.0", id: null, error: { code, message } });

/**
 * The assistant's MCP server. Private: only agent-api reaches it, and it holds no credentials of its own. Every
 * request brings the supplier's token, and supplier-api decides what that token may see.
 */
export function createApp(options: AppOptions = {}) {
  const supplierApiUrl = options.supplierApiUrl ?? process.env.SUPPLIER_API_URL ?? "http://localhost:4002/v1";
  const app = express();
  app.disable("x-powered-by");

  app.get("/health", (_req, res) => {
    res.json({ status: "ok", service: "mcp-server" });
  });

  app.post("/mcp", (req, res, next) => {
    const token = /^bearer (\S+)$/i.exec(req.header("authorization") ?? "")?.[1];
    if (!token) {
      res.status(401).json(failed(-32001, "Missing token."));
      return;
    }
    res.locals.token = token;
    next();
  }, express.json({ limit: "200kb" }), async (req, res) => {
    // Stateless: a server per request, so nothing of one supplier's can reach another's.
    const server = createToolServer(createReader(supplierApiUrl, res.locals.token as string, req.header("x-supplier-id")));
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    res.on("close", () => {
      void transport.close();
      void server.close();
    });
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  });
  // No sessions: nothing to listen to or end.
  app.all("/mcp", (_req, res) => {
    res.status(405).set("Allow", "POST").json(failed(-32000, "Method not allowed."));
  });

  const onError: ErrorRequestHandler = (error, _req, res, _next) => {
    const status = typeof error?.status === "number" && error.status < 500 ? error.status : 500;
    if (status === 500) console.error(`mcp-server: ${error instanceof Error ? error.name : "error"}`);
    if (!res.headersSent) res.status(status).json(failed(-32603, "The request failed."));
  };
  app.use(onError);
  return app;
}
