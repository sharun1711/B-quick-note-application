# QuickNotes — Full-Stack CRUD Application

A zero-dependency full-stack Notes CRUD application with a Node.js RESTful API, local JSON file persistence, and a responsive frontend powered by asynchronous `fetch()` requests.

## Project Structure

- `server.js` — Node.js HTTP server serving static assets and REST API endpoints
- `store/notesStore.js` — Serialized atomic JSON file store (`data/notes.json`)
- `public/index.html` — Semantic HTML5 interface and edit dialog
- `public/styles.css` — Responsive layout and editorial card styling
- `public/app.js` — Asynchronous `fetch()` client for creating, reading, updating, filtering, and deleting notes
- `test/api.test.js` — Automated integration test suite using `node:test`

## REST API Endpoints

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/notes` | List all notes (supports optional `?q=` search and `?tag=` filter) |
| `GET` | `/notes/:id` | Retrieve a single note by ID |
| `POST` | `/notes` | Create a new note (`title`, `content`, optional `tag`, `color`) |
| `PATCH` / `PUT` | `/notes/:id` | Update an existing note |
| `DELETE` | `/notes/:id` | Delete a single note by ID |
| `DELETE` | `/notes` | Delete by `?id=` or JSON `{ "id": "..." }`, or clear all notes when no ID is given |
| `GET` | `/health` | Health check (`{ "status": "ok" }`) |

## Running Locally

```bash
npm start
```

Open `http://127.0.0.1:3000` in your browser.

## Running Tests

```bash
npm test
```
