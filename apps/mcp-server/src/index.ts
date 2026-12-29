import { createApp } from "./app";

const port = Number(process.env.PORT ?? 4008);

createApp().listen(port, () => {
  console.log(`mcp-server listening on http://localhost:${port} (private: for agent-api only)`);
});
