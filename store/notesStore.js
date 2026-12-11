import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import path from "node:path";

const DEFAULT_SEED_NOTES = [
  {
    id: "welcome-note-1",
    title: "Welcome to QuickNotes",
    content:
      "This full-stack app persists notes to a local JSON store via RESTful endpoints (GET, POST, PATCH, DELETE) using asynchronous fetch() calls.",
    tag: "General",
    color: "indigo",
    createdAt: "2026-12-12T00:00:00.000Z",
    updatedAt: "2026-12-12T00:00:00.000Z",
  },
  {
    id: "welcome-note-2",
    title: "Keyboard Shortcut",
    content:
      "Press Ctrl+Enter (or Cmd+Enter on macOS) inside the note editor to save a note right away. Click Edit on any card to update it inline.",
    tag: "Tip",
    color: "emerald",
    createdAt: "2026-12-12T00:01:00.000Z",
    updatedAt: "2026-12-12T00:01:00.000Z",
  },
];

const VALID_COLORS = new Set(["slate", "indigo", "emerald", "amber", "rose"]);

/**
 * Local JSON file-backed notes store with serialized writes.
 */
export class NotesStore {
  /**
   * @param {string} filePath Absolute path to the JSON storage file.
   * @param {{ seedIfMissing?: boolean }} [options]
   */
  constructor(filePath, options = {}) {
    this.filePath = filePath;
    this.seedIfMissing = options.seedIfMissing ?? true;
    this._writeQueue = Promise.resolve();
  }

  /**
   * Serializes mutating operations to prevent concurrent write corruption.
   * @template T
   * @param {() => Promise<T>} fn
   * @returns {Promise<T>}
   */
  _enqueue(fn) {
    const task = this._writeQueue.then(fn, fn);
    this._writeQueue = task.then(
      () => undefined,
      () => undefined
    );
    return task;
  }

  async _ensureInitialized() {
    const dir = path.dirname(this.filePath);
    await mkdir(dir, { recursive: true });
    try {
      await readFile(this.filePath, "utf8");
    } catch (err) {
      if (err && err.code === "ENOENT") {
        const initial = this.seedIfMissing ? DEFAULT_SEED_NOTES : [];
        await this._writeRaw(initial);
      } else {
        throw err;
      }
    }
  }

  async _readRaw() {
    await this._ensureInitialized();
    const raw = await readFile(this.filePath, "utf8");
    if (!raw.trim()) {
      return [];
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      throw new Error("Notes store JSON must contain an array");
    }
    return parsed;
  }

  async _writeRaw(notes) {
    const dir = path.dirname(this.filePath);
    await mkdir(dir, { recursive: true });
    const tempPath = `${this.filePath}.${process.pid}.${Date.now()}.tmp`;
    await writeFile(tempPath, JSON.stringify(notes, null, 2) + "\n", "utf8");
    await rename(tempPath, this.filePath);
  }

  /**
   * Returns all notes sorted by updatedAt descending (newest first).
   * @returns {Promise<Array<object>>}
   */
  async getAll() {
    const notes = await this._readRaw();
    return [...notes].sort(
      (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );
  }

  /**
   * Creates and persists a new note.
   * @param {{ title?: string, content: string, tag?: string, color?: string }} input
   * @returns {Promise<object>}
   */
  async create(input) {
    return this._enqueue(async () => {
      const notes = await this._readRaw();
      const now = new Date().toISOString();
      const title = typeof input.title === "string" ? input.title.trim() : "";
      const content = typeof input.content === "string" ? input.content.trim() : "";
      const tag =
        typeof input.tag === "string" && input.tag.trim()
          ? input.tag.trim().slice(0, 24)
          : "General";
      const color = VALID_COLORS.has(input.color) ? input.color : "slate";

      const note = {
        id: randomUUID(),
        title: title || "Untitled Note",
        content,
        tag,
        color,
        createdAt: now,
        updatedAt: now,
      };

      notes.unshift(note);
      await this._writeRaw(notes);
      return note;
    });
  }

  /**
   * Updates an existing note by ID.
   * @param {string} id
   * @param {{ title?: string, content?: string, tag?: string, color?: string }} updates
   * @returns {Promise<object | null>}
   */
  async update(id, updates) {
    return this._enqueue(async () => {
      const notes = await this._readRaw();
      const index = notes.findIndex((n) => n.id === id);
      if (index === -1) {
        return null;
      }

      const existing = notes[index];
      const nextTitle =
        typeof updates.title === "string"
          ? updates.title.trim() || "Untitled Note"
          : existing.title;
      const nextContent =
        typeof updates.content === "string" ? updates.content.trim() : existing.content;
      const nextTag =
        typeof updates.tag === "string"
          ? updates.tag.trim().slice(0, 24) || "General"
          : existing.tag;
      const nextColor = VALID_COLORS.has(updates.color) ? updates.color : existing.color;

      const updated = {
        ...existing,
        title: nextTitle,
        content: nextContent,
        tag: nextTag,
        color: nextColor,
        updatedAt: new Date().toISOString(),
      };

      notes[index] = updated;
      await this._writeRaw(notes);
      return updated;
    });
  }

  /**
   * Deletes a single note by ID.
   * @param {string} id
   * @returns {Promise<object | null>}
   */
  async deleteById(id) {
    return this._enqueue(async () => {
      const notes = await this._readRaw();
      const index = notes.findIndex((n) => n.id === id);
      if (index === -1) {
        return null;
      }
      const [removed] = notes.splice(index, 1);
      await this._writeRaw(notes);
      return removed;
    });
  }

  /**
   * Deletes all notes from the store.
   * @returns {Promise<number>} Count of deleted notes.
   */
  async deleteAll() {
    return this._enqueue(async () => {
      const notes = await this._readRaw();
      const count = notes.length;
      await this._writeRaw([]);
      return count;
    });
  }
}
