import { createApp } from "./app";
import { settle } from "./loads";
import { expireLoads } from "./upkeep";

const port = Number(process.env.PORT ?? 4009);
const EVERY_MS = 5 * 60 * 1000;

const upkeep = () =>
  settle()
    .then(() => expireLoads())
    .catch((error: unknown) => console.error(`load upkeep failed: ${error instanceof Error ? error.message : "error"}`));

createApp().listen(port, () => {
  console.log(`delivery-api listening on http://localhost:${port}`);
});
void upkeep();
setInterval(upkeep, EVERY_MS).unref();
