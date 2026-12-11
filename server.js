import http from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { NotesStore } from "./store/notesStore.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
};

const MAX_BODY_BYTES = 1024 * 64; // 64 KB limit for JSON payloads

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Cache-Control": "no-store",
  });
  res.end(body);
}

function parseJsonObject(raw, required) {
  const trimmed = raw.trim();
  if (!trimmed) {
    if (required) {
      throw new HttpError(400, "Request body must not be empty.");
    }
    return null;
  }

  try {
    const parsed = JSON.parse(trimmed);
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new HttpError(400, "Request body must be a JSON object.");
    }
    return parsed;
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw new HttpError(400, "Invalid JSON payload.");
  }
}

async function readJsonBody(req, { required = true } = {}) {
  // Vercel's Node.js runtime may pre-parse req.body before invoking the handler.
  if (req.body !== undefined) {
    if (typeof req.body === "string") {
      return parseJsonObject(req.body, required);
    }
    if (Buffer.isBuffer(req.body)) {
      return parseJsonObject(req.body.toString("utf8"), required);
    }
    if (req.body === null || typeof req.body !== "object" || Array.isArray(req.body)) {
      throw new HttpError(400, "Request body must be a JSON object.");
    }
    if (Object.keys(req.body).length === 0 && required) {
      throw new HttpError(400, "Request body must not be empty.");
    }
    return req.body;
  }

  const chunks = [];
  let totalBytes = 0;

  for await (const chunk of req) {
    totalBytes += chunk.length;
    if (totalBytes > MAX_BODY_BYTES) {
      throw new HttpError(413, "Request payload is too large (max 64 KB).");
    }
    chunks.push(chunk);
  }

  return parseJsonObject(Buffer.concat(chunks).toString("utf8"), required);
}

function validateNoteCreate(body) {
  const title = typeof body.title === "string" ? body.title.trim() : "";
  const content = typeof body.content === "string" ? body.content.trim() : "";

  if (!content && !title) {
    throw new HttpError(400, "Please provide a note title or content.");
  }
  if (!content) {
    throw new HttpError(400, "Note content is required.");
  }
  if (title.length > 120) {
    throw new HttpError(400, "Title must be 120 characters or fewer.");
  }
  if (content.length > 5000) {
    throw new HttpError(400, "Content must be 5000 characters or fewer.");
  }

  return {
    title,
    content,
    tag: typeof body.tag === "string" ? body.tag : undefined,
    color: typeof body.color === "string" ? body.color : undefined,
  };
}

function validateNoteUpdate(body) {
  const updates = {};
  if ("title" in body) {
    if (typeof body.title !== "string" || body.title.trim().length > 120) {
      throw new HttpError(400, "Title must be a string up to 120 characters.");
    }
    updates.title = body.title;
  }
  if ("content" in body) {
    if (
      typeof body.content !== "string" ||
      !body.content.trim() ||
      body.content.trim().length > 5000
    ) {
      throw new HttpError(400, "Content must be a non-empty string up to 5000 characters.");
    }
    updates.content = body.content;
  }
  if ("tag" in body) {
    if (typeof body.tag !== "string") {
      throw new HttpError(400, "Tag must be a string.");
    }
    updates.tag = body.tag;
  }
  if ("color" in body) {
    if (typeof body.color !== "string") {
      throw new HttpError(400, "Color must be a string.");
    }
    updates.color = body.color;
  }

  if (Object.keys(updates).length === 0) {
    throw new HttpError(400, "No valid update fields provided.");
  }
  return updates;
}

async function serveStatic(publicDir, reqPath, res) {
  const safeRelative = reqPath === "/" ? "index.html" : reqPath.replace(/^\/+/, "");
  const resolved = path.resolve(publicDir, safeRelative);

  if (!resolved.startsWith(path.resolve(publicDir))) {
    sendJson(res, 403, { error: "Forbidden" });
    return;
  }

  try {
    const data = await readFile(resolved);
    const ext = path.extname(resolved).toLowerCase();
    res.writeHead(200, {
      "Content-Type": MIME_TYPES[ext] || "application/octet-stream",
      "Content-Length": data.length,
    });
    res.end(data);
  } catch (err) {
    if (err && (err.code === "ENOENT" || err.code === "EISDIR")) {
      sendJson(res, 404, { error: "Not found" });
      return;
    }
    throw err;
  }
}

/**
 * Creates the HTTP request handler shared by the local server and Vercel serverless function.
 * @param {{ dataFile?: string, publicDir?: string, seedIfMissing?: boolean }} [options]
 * @returns {(req: http.IncomingMessage, res: http.ServerResponse) => Promise<void>}
 */
export function createRequestHandler(options = {}) {
  const dataFile = options.dataFile || path.join(__dirname, "data", "notes.json");
  const publicDir = options.publicDir || path.join(__dirname, "public");
  const store = new NotesStore(dataFile, {
    seedIfMissing: options.seedIfMissing ?? true,
  });

  return async (req, res) => {
    try {
      const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
      const pathname = decodeURIComponent(url.pathname);
      const method = (req.method || "GET").toUpperCase();

      if (method === "OPTIONS") {
        res.writeHead(204, {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type",
        });
        res.end();
        return;
      }

      if (pathname === "/health" && method === "GET") {
        sendJson(res, 200, { status: "ok" });
        return;
      }

      // REST API: /notes and /notes/:id
      if (pathname === "/notes" || pathname.startsWith("/notes/")) {
        const idSegment = pathname.startsWith("/notes/")
          ? pathname.slice("/notes/".length)
          : "";

        if (idSegment.includes("/")) {
          sendJson(res, 404, { error: "Endpoint not found." });
          return;
        }

        if (method === "GET" && !idSegment) {
          const query = (url.searchParams.get("q") || "").trim().toLowerCase();
          const tag = (url.searchParams.get("tag") || "").trim().toLowerCase();
          let notes = await store.getAll();
          if (query) {
            notes = notes.filter(
              (n) =>
                n.title.toLowerCase().includes(query) ||
                n.content.toLowerCase().includes(query) ||
                (n.tag || "").toLowerCase().includes(query)
            );
          }
          if (tag && tag !== "all") {
            notes = notes.filter((n) => (n.tag || "").toLowerCase() === tag);
          }
          sendJson(res, 200, { notes, count: notes.length });
          return;
        }

        if (method === "GET" && idSegment) {
          const notes = await store.getAll();
          const found = notes.find((n) => n.id === idSegment);
          if (!found) {
            sendJson(res, 404, { error: "Note not found." });
            return;
          }
          sendJson(res, 200, { note: found });
          return;
        }

        if (method === "POST" && !idSegment) {
          const body = await readJsonBody(req, { required: true });
          const valid = validateNoteCreate(body);
          const created = await store.create(valid);
          sendJson(res, 201, { note: created });
          return;
        }

        if ((method === "PUT" || method === "PATCH") && idSegment) {
          const body = await readJsonBody(req, { required: true });
          const updates = validateNoteUpdate(body);
          const updated = await store.update(idSegment, updates);
          if (!updated) {
            sendJson(res, 404, { error: "Note not found." });
            return;
          }
          sendJson(res, 200, { note: updated });
          return;
        }

        if (method === "DELETE") {
          // Support DELETE /notes/:id, DELETE /notes?id=<id>, DELETE /notes with { id }, or DELETE /notes (clear all)
          let targetId = idSegment || url.searchParams.get("id") || "";
          if (!targetId) {
            const body = await readJsonBody(req, { required: false });
            if (body && typeof body.id === "string") {
              targetId = body.id.trim();
            }
          }

          if (targetId) {
            const removed = await store.deleteById(targetId);
            if (!removed) {
              sendJson(res, 404, { error: "Note not found." });
              return;
            }
            sendJson(res, 200, { deleted: removed });
            return;
          }

          const deletedCount = await store.deleteAll();
          sendJson(res, 200, { deletedCount, notes: [] });
          return;
        }

        sendJson(res, 405, { error: `Method ${method} not allowed on ${pathname}.` });
        return;
      }

      if (method === "GET") {
        await serveStatic(publicDir, pathname, res);
        return;
      }

      sendJson(res, 404, { error: "Route not found." });
    } catch (err) {
      if (err instanceof HttpError) {
        sendJson(res, err.status, { error: err.message });
        return;
      }
      console.error("Unhandled server error:", err);
      sendJson(res, 500, { error: "Internal server error." });
    }
  };
}

/**
 * Creates the HTTP server for the Notes CRUD application.
 * @param {{ dataFile?: string, publicDir?: string, seedIfMissing?: boolean }} [options]
 * @returns {http.Server}
 */
export function createAppServer(options = {}) {
  return http.createServer(createRequestHandler(options));
}

const isMainModule =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);

if (isMainModule) {
  const PORT = Number(process.env.PORT) || 3000;
  const HOST = process.env.HOST || "127.0.0.1";
  const server = createAppServer();
  server.listen(PORT, HOST, () => {
    console.log(`Notes CRUD app running at http://${HOST}:${PORT}`);
  });
}
