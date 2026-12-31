import { createApp } from "./app";

const port = Number(process.env.PORT ?? 4010);

createApp().listen(port, () => {
  console.log(`payment-api listening on http://localhost:${port}`);
});
