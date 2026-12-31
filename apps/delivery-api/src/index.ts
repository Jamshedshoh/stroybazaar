import { createApp } from "./app";

const port = Number(process.env.PORT ?? 4009);

createApp().listen(port, () => {
  console.log(`delivery-api listening on http://localhost:${port}`);
});
