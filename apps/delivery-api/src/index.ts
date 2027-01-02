import { createApp } from "./app";
import { createNotify, readSmsSender } from "./notices";
import { tellDrivers } from "./upkeep";

const port = Number(process.env.PORT ?? 4009);
/** A driver whose load was cancelled may be on the way: they hear within this long. */
const EVERY_MS = 60 * 1000;
const notify = createNotify(readSmsSender());

const failed = (error: unknown) => console.error(`load upkeep failed: ${error instanceof Error ? error.message : "error"}`);
const upkeep = () => tellDrivers(notify).catch(failed);

createApp().listen(port, () => {
  console.log(`delivery-api listening on http://localhost:${port}`);
});
void upkeep();
setInterval(upkeep, EVERY_MS).unref();
