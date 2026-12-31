import { createApp, resolveOptions } from "./app";
import { checkDue } from "./upkeep";

const port = Number(process.env.PORT ?? 4010);
const config = resolveOptions();
const EVERY_MS = 15_000;

let busy = false;
async function upkeep() {
  if (busy) return;
  busy = true;
  try {
    if (config.gateway) await checkDue(config.gateway);
  } catch (error) {
    console.error(`payment upkeep failed: ${error instanceof Error ? error.message : "error"}`);
  } finally {
    busy = false;
  }
}

createApp(config).listen(port, () => {
  console.log(`payment-api listening on http://localhost:${port}`);
});
void upkeep();
setInterval(upkeep, EVERY_MS).unref();
