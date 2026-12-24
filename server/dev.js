import "dotenv/config";
import express from "express";
import { createServer as createViteServer } from "vite";
import { createServer } from "node:http";
import handler from "./handler.js";
import casinoTick from "../api/casino-tick.js";
import voiceIngest from "../api/voice-ingest.js";
import { handleDiscordRequest } from "./discord-interactions.js";
import { mountRaidWatch } from "./raid-watch.js";
import { mountPlaza } from "./plaza.js";
const app = express();
const httpServer = createServer(app);
mountPlaza(httpServer);
mountRaidWatch(httpServer);
app.all(
  "/api/discord",
  express.raw({ type: "*/*", limit: "64kb" }),
  async (req, res) => {
    const request = new Request("http://127.0.0.1/api/discord", {
      method: req.method,
      headers: req.headers,
      ...(!["GET", "HEAD"].includes(req.method) ? { body: req.body } : {}),
    });
    const response = await handleDiscordRequest(request, (job) =>
      job.catch(() => {}),
    );
    res.status(response.status);
    response.headers.forEach((value, name) => res.setHeader(name, value));
    res.send(Buffer.from(await response.arrayBuffer()));
  },
);
app.all("/api/app", express.json({ limit: "1mb" }), handler);
app.use(express.json({ limit: "64kb" }));
app.all("/api/casino-tick", casinoTick);
app.all("/api/voice-ingest", voiceIngest);
const vite = await createViteServer({
  server: { middlewareMode: true, hmr: { server: httpServer } },
  appType: "spa",
});
app.use(vite.middlewares);
httpServer.listen(Number(process.env.PORT) || 5173, "127.0.0.1", () =>
  console.log("DNWeb: http://127.0.0.1:" + (process.env.PORT || 5173)),
);
