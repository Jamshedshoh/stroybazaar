import { createApp } from "./app";
import { cleanUp, recoverInterrupted } from "./upkeep";

const port = Number(process.env.PORT ?? 4007);
const DAY_MS = 24 * 60 * 60 * 1000;

if (!process.env.ANTHROPIC_API_KEY?.trim()) console.warn("ANTHROPIC_API_KEY is not set: the assistant tells suppliers it isn't available");

const upkeep = () => cleanUp().catch((error: unknown) => console.error(`assistant clean-up failed: ${error instanceof Error ? error.name : "error"}`));

// Before the first request, so that it never ends an answer that has just begun.
await recoverInterrupted();
createApp().listen(port, () => {
  console.log(`agent-api listening on http://localhost:${port}`);
});
void upkeep();
setInterval(upkeep, DAY_MS).unref();
