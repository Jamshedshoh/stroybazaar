import { createApp } from "./app";

const port = Number(process.env.PORT ?? 4006);

createApp().listen(port, () => {
  console.log(`help-api listening on http://localhost:${port}`);
});
