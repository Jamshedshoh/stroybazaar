import { createApp, resolveOptions } from "./app";
import { startDeliveryLoop } from "./delivery-check";

const port = Number(process.env.PORT ?? 4005);
const options = resolveOptions();

createApp(options).listen(port, () => {
  console.log(`message-api listening on http://localhost:${port}`);
});

// Fills in delivered / undelivered for SMS and push every five minutes.
startDeliveryLoop(options.providers);
