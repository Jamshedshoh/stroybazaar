import { createApp, resolveOptions } from "./app";
import { askRefunds, checkDue, releaseOverdue } from "./upkeep";

const port = Number(process.env.PORT ?? 4010);
const config = resolveOptions();
const EVERY_MS = 15_000;

const failed = (error: unknown) => console.error(`payment upkeep failed: ${error instanceof Error ? error.message : "error"}`);

let busy = false;
async function upkeep() {
  if (busy) return;
  busy = true;
  try {
    const { gateway } = config;
    await releaseOverdue().catch(failed);
    if (gateway) {
      await checkDue(gateway).catch(failed);
      await askRefunds(gateway).catch(failed);
    }
  } finally {
    busy = false;
  }
}

createApp(config).listen(port, () => {
  console.log(`payment-api listening on http://localhost:${port}`);
});
void upkeep();
setInterval(upkeep, EVERY_MS).unref();
