import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createAppServer } from "../server.js";

let tempDir;
let dataFile;
let server;
let baseUrl;

before(async () => {
  tempDir = await mkdtemp(path.join(os.tmpdir(), "notes-crud-test-"));
  dataFile = path.join(tempDir, "notes.json");
  server = createAppServer({ dataFile, seedIfMissing: false });
  await new Promise((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });
  const addr = server.address();
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  if (tempDir) {
    await rm(tempDir, { recursive: true, force: true });
  }
});

describe("Notes CRUD REST API", () => {
  let createdId;

  it("serves frontend static assets at GET /", async () => {
    const res = await fetch(`${baseUrl}/`);
    assert.equal(res.status, 200);
    const html = await res.text();
    assert.match(html, /QuickNotes/);
    assert.match(html, /app\.js/);
  });

  it("GET /notes returns an empty list initially", async () => {
    const res = await fetch(`${baseUrl}/notes`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.deepEqual(body.notes, []);
    assert.equal(body.count, 0);
  });

  it("POST /notes validates required content", async () => {
    const res = await fetch(`${baseUrl}/notes`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "No body", content: "   " }),
    });
    assert.equal(res.status, 400);
    const body = await res.json();
    assert.match(body.error, /content is required/i);
  });

  it("POST /notes creates a note and persists it to the JSON file", async () => {
    const res = await fetch(`${baseUrl}/notes`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Architecture Plan",
        content: "Use RESTful endpoints and local JSON persistence.",
        tag: "Work",
        color: "indigo",
      }),
    });
    assert.equal(res.status, 201);
    const body = await res.json();
    assert.ok(body.note.id);
    assert.equal(body.note.title, "Architecture Plan");
    assert.equal(body.note.tag, "Work");
    assert.equal(body.note.color, "indigo");
    createdId = body.note.id;

    const stored = JSON.parse(await readFile(dataFile, "utf8"));
    assert.equal(stored.length, 1);
    assert.equal(stored[0].id, createdId);
  });

  it("GET /notes supports search query filtering", async () => {
    await fetch(`${baseUrl}/notes`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Grocery List",
        content: "Apples and coffee beans",
        tag: "Personal",
        color: "emerald",
      }),
    });

    const res = await fetch(`${baseUrl}/notes?q=coffee`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.count, 1);
    assert.equal(body.notes[0].title, "Grocery List");
  });

  it("PATCH /notes/:id updates an existing note", async () => {
    const res = await fetch(`${baseUrl}/notes/${createdId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Updated Architecture Plan",
        color: "amber",
      }),
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.note.title, "Updated Architecture Plan");
    assert.equal(body.note.color, "amber");
  });

  it("DELETE /notes/:id deletes a single note", async () => {
    const res = await fetch(`${baseUrl}/notes/${createdId}`, {
      method: "DELETE",
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.deleted.id, createdId);

    const checkRes = await fetch(`${baseUrl}/notes/${createdId}`);
    assert.equal(checkRes.status, 404);
  });

  it("DELETE /notes supports JSON body id and clearing all notes", async () => {
    const createRes = await fetch(`${baseUrl}/notes`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "Temp", content: "Delete via body" }),
    });
    const { note } = await createRes.json();

    const delByBody = await fetch(`${baseUrl}/notes`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: note.id }),
    });
    assert.equal(delByBody.status, 200);

    const clearAll = await fetch(`${baseUrl}/notes`, { method: "DELETE" });
    assert.equal(clearAll.status, 200);
    const clearBody = await clearAll.json();
    assert.equal(clearBody.deletedCount, 1);

    const finalList = await fetch(`${baseUrl}/notes`);
    const finalBody = await finalList.json();
    assert.equal(finalBody.count, 0);
  });

  it("Vercel serverless handler works with pre-parsed req.body", async () => {
    const { default: vercelHandler } = await import("../api/index.js");
    const mockRes = () => {
      const res = {
        status: 0,
        headers: {},
        body: "",
        writeHead(status, headers) {
          res.status = status;
          res.headers = headers;
        },
        end(chunk) {
          res.body = chunk ? String(chunk) : "";
        },
      };
      return res;
    };

    const healthRes = mockRes();
    await vercelHandler({ url: "/health", method: "GET", headers: {} }, healthRes);
    assert.equal(healthRes.status, 200);
    assert.equal(JSON.parse(healthRes.body).status, "ok");

    const postRes = mockRes();
    await vercelHandler(
      {
        url: "/notes",
        method: "POST",
        headers: {},
        body: { title: "Vercel Note", content: "Pre-parsed body test" },
      },
      postRes
    );
    assert.equal(postRes.status, 201);
    const created = JSON.parse(postRes.body).note;
    assert.equal(created.title, "Vercel Note");

    const delRes = mockRes();
    await vercelHandler(
      { url: `/notes/${created.id}`, method: "DELETE", headers: {} },
      delRes
    );
    assert.equal(delRes.status, 200);
  });
});
