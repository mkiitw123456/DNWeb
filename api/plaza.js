import { createServer } from "node:http";
import { mountPlaza } from "../server/plaza.js";
const server = createServer((req, res) => res.writeHead(426).end());
mountPlaza(server);
export default server;
