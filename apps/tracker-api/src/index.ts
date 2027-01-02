import { createApp } from "./app";
import { readPush, tellBuyers } from "./notices";
import { dropLeftovers } from "./positions";

const port = Number(process.env.PORT ?? 4011);
const TELL_MS = 30_000;
const push = readPush(process.env);

createApp().listen(port, () => {
  console.log(`tracker-api listening on http://localhost:${port}`);
});

let busy = false;
const tell = async () => {
  // Slow pushes: the next check waits for its turn.
  if (busy) return;
  busy = true;
  await tellBuyers(push).catch((error: unknown) => console.error(`buyers not told: ${error instanceof Error ? error.message : "error"}`));
  await dropLeftovers().catch((error: unknown) => console.error(`old positions not deleted: ${error instanceof Error ? error.message : "error"}`));
  busy = false;
};
void tell();
setInterval(tell, TELL_MS).unref();
