import os from "node:os";
import path from "node:path";
import { createRequestHandler } from "../server.js";

// Vercel serverless filesystems are read-only outside os.tmpdir().
// Note: /tmp is ephemeral across cold starts; use an external DB (e.g. Postgres/KV) for durable production storage.
const dataFile = process.env.VERCEL
  ? path.join(os.tmpdir(), "notes.json")
  : path.join(process.cwd(), "data", "notes.json");

const handler = createRequestHandler({
  dataFile,
  seedIfMissing: true,
});

export default function vercelHandler(req, res) {
  return handler(req, res);
}
