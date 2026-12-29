import type Anthropic from "@anthropic-ai/sdk";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { AssistantCard } from "@stroybazaar/shared";

/** Who the assistant is working for: their own token, passed on to supplier-api. */
export type Caller = { token: string; supplierId: string };

export type ToolAnswer = { text: string; isError: boolean; card?: AssistantCard };

const TOOL_TIMEOUT_MS = 30_000;

/** The tools of mcp-server, used as `caller`. */
export async function connectTools(mcpUrl: string, caller: Caller) {
  const client = new Client({ name: "agent-api", version: "1.0.0" });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(mcpUrl), {
      requestInit: { headers: { Authorization: `Bearer ${caller.token}`, "X-Supplier-Id": caller.supplierId } },
    }),
  );
  const { tools } = await client.listTools();
  return {
    // Always in the same order: they come first in every request, so a change would cost the whole cache.
    tools: tools
      .map((tool): Anthropic.Beta.BetaTool => ({ name: tool.name, description: tool.description, input_schema: tool.inputSchema as Anthropic.Beta.BetaTool.InputSchema }))
      .sort((a, b) => (a.name < b.name ? -1 : 1)),
    async call(name: string, input: unknown): Promise<ToolAnswer> {
      try {
        const result = await client.callTool({ name, arguments: input as Record<string, unknown> }, undefined, { timeout: TOOL_TIMEOUT_MS });
        const text = (result.content as { type: string; text?: string }[]).map((part) => part.text ?? "").join("\n");
        const card = result.isError ? undefined : (result.structuredContent as { card?: AssistantCard } | undefined)?.card;
        return { text, isError: !!result.isError, card };
      } catch (error) {
        console.error(`tool ${name} failed: ${error instanceof Error ? error.name : "error"}`);
        return { text: "This tool didn't work.", isError: true };
      }
    },
    close: () => client.close(),
  };
}
