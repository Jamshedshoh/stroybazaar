import { createApp } from "./app";

const port = Number(process.env.PORT ?? 4005);

createApp().listen(port, () => {
  console.log(`message-api listening on http://localhost:${port}`);
});
