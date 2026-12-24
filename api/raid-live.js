import { createServer } from "node:http";
import { mountRaidWatch } from "../server/raid-watch.js";
const server = createServer((req, res) => res.writeHead(426).end());
mountRaidWatch(server);
export default server;
