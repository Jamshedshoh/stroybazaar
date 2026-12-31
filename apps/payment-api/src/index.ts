import { createApp, resolveOptions } from "./app";
import { readPush, remindPasses, tellPlaceGone } from "./notices";
import { askRefunds, checkDue, releaseOverdue } from "./upkeep";

const port = Number(process.env.PORT ?? 4010);
const config = resolveOptions();
const { gateway } = config;
const push = readPush(process.env);

const failed = (error: unknown) => console.error(`payment upkeep failed: ${error instanceof Error ? error.message : "error"}`);

/** Runs `jobs` now and every `ms`, one after another, and never twice at the same time. */
function keepDoing(ms: number, ...jobs: (() => Promise<void>)[]) {
  let busy = false;
  const run = async () => {
    if (busy) return;
    busy = true;
    for (const job of jobs) await job().catch(failed);
    busy = false;
  };
  void run();
  setInterval(run, ms).unref();
}

createApp(config).listen(port, () => {
  console.log(`payment-api listening on http://localhost:${port}`);
});
keepDoing(15_000, () => releaseOverdue(), ...(gateway ? [() => checkDue(gateway), () => askRefunds(gateway)] : []));
// On their own, so slow pushes never hold up the money.
keepDoing(60_000, () => tellPlaceGone(push), () => remindPasses(push));
