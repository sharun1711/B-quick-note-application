const state = {
  notes: [],
  search: "",
  tag: "all",
  confirmClearAll: false,
};

const els = {
  apiStatus: document.getElementById("api-status"),
  apiStatusText: document.getElementById("api-status-text"),
  notesCount: document.getElementById("notes-count"),
  noteForm: document.getElementById("note-form"),
  noteTitle: document.getElementById("note-title"),
  noteContent: document.getElementById("note-content"),
  noteTag: document.getElementById("note-tag"),
  charCount: document.getElementById("char-count"),
  formError: document.getElementById("form-error"),
  saveBtn: document.getElementById("save-btn"),
  resetBtn: document.getElementById("reset-btn"),
  searchInput: document.getElementById("search-input"),
  tagFilter: document.getElementById("tag-filter"),
  clearAllBtn: document.getElementById("clear-all-btn"),
  notesGrid: document.getElementById("notes-grid"),
  emptyState: document.getElementById("empty-state"),
  emptyTitle: document.getElementById("empty-title"),
  emptyDescription: document.getElementById("empty-description"),
  editDialog: document.getElementById("edit-dialog"),
  editForm: document.getElementById("edit-form"),
  editId: document.getElementById("edit-id"),
  editTitle: document.getElementById("edit-title"),
  editContent: document.getElementById("edit-content"),
  editTag: document.getElementById("edit-tag"),
  editColor: document.getElementById("edit-color"),
  editError: document.getElementById("edit-error"),
  updateBtn: document.getElementById("update-btn"),
  closeEditBtn: document.getElementById("close-edit-btn"),
  cancelEditBtn: document.getElementById("cancel-edit-btn"),
  toastRegion: document.getElementById("toast-region"),
};

function setStatus(mode, text) {
  els.apiStatus.classList.remove("is-online", "is-error");
  if (mode === "online") els.apiStatus.classList.add("is-online");
  if (mode === "error") els.apiStatus.classList.add("is-error");
  els.apiStatusText.textContent = text;
}

function showToast(message, isError = false) {
  const toast = document.createElement("div");
  toast.className = `toast${isError ? " is-error" : ""}`;
  toast.textContent = message;
  els.toastRegion.appendChild(toast);
  setTimeout(() => {
    toast.remove();
  }, 2800);
}

function showFormError(targetEl, message) {
  if (!message) {
    targetEl.hidden = true;
    targetEl.textContent = "";
    return;
  }
  targetEl.textContent = message;
  targetEl.hidden = false;
}

async function apiRequest(url, options = {}) {
  const response = await fetch(url, {
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
    ...options,
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || `Request failed (${response.status})`);
  }
  return data;
}

function formatTimestamp(isoString) {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

function updateTagFilterOptions() {
  const previous = state.tag;
  const uniqueTags = Array.from(
    new Set(state.notes.map((n) => n.tag || "General"))
  ).sort((a, b) => a.localeCompare(b));

  els.tagFilter.innerHTML = "";
  const allOption = document.createElement("option");
  allOption.value = "all";
  allOption.textContent = "All tags";
  els.tagFilter.appendChild(allOption);

  for (const tag of uniqueTags) {
    const opt = document.createElement("option");
    opt.value = tag.toLowerCase();
    opt.textContent = tag;
    els.tagFilter.appendChild(opt);
  }

  const stillExists = Array.from(els.tagFilter.options).some(
    (o) => o.value === previous
  );
  state.tag = stillExists ? previous : "all";
  els.tagFilter.value = state.tag;
}

function getFilteredNotes() {
  const q = state.search.trim().toLowerCase();
  return state.notes.filter((note) => {
    const matchesTag =
      state.tag === "all" || (note.tag || "General").toLowerCase() === state.tag;
    if (!matchesTag) return false;
    if (!q) return true;
    return (
      note.title.toLowerCase().includes(q) ||
      note.content.toLowerCase().includes(q) ||
      (note.tag || "").toLowerCase().includes(q)
    );
  });
}

function createNoteCard(note) {
  const card = document.createElement("article");
  card.className = "note-card";
  card.dataset.id = note.id;
  card.dataset.color = note.color || "slate";

  const head = document.createElement("div");
  head.className = "note-card-head";

  const title = document.createElement("h3");
  title.className = "note-title";
  title.textContent = note.title;

  const tag = document.createElement("span");
  tag.className = "note-tag";
  tag.textContent = note.tag || "General";

  head.append(title, tag);

  const body = document.createElement("p");
  body.className = "note-body";
  body.textContent = note.content;

  const footer = document.createElement("div");
  footer.className = "note-footer";

  const time = document.createElement("time");
  time.className = "note-time";
  time.dateTime = note.updatedAt;
  time.textContent = `Updated ${formatTimestamp(note.updatedAt)}`;

  const actions = document.createElement("div");
  actions.className = "note-actions";

  const editBtn = document.createElement("button");
  editBtn.type = "button";
  editBtn.className = "card-btn edit-btn";
  editBtn.textContent = "Edit";
  editBtn.addEventListener("click", () => openEditModal(note));

  const deleteBtn = document.createElement("button");
  deleteBtn.type = "button";
  deleteBtn.className = "card-btn delete-btn";
  deleteBtn.textContent = "Delete";
  deleteBtn.addEventListener("click", () => handleDeleteNote(note.id, deleteBtn));

  actions.append(editBtn, deleteBtn);
  footer.append(time, actions);

  card.append(head, body, footer);
  return card;
}

function renderNotes() {
  const filtered = getFilteredNotes();
  const total = state.notes.length;
  els.notesCount.textContent = `${total} ${total === 1 ? "note" : "notes"}`;
  els.clearAllBtn.disabled = total === 0;

  els.notesGrid.innerHTML = "";
  if (filtered.length === 0) {
    els.emptyState.hidden = false;
    if (total > 0) {
      els.emptyTitle.textContent = "No matching notes";
      els.emptyDescription.textContent =
        "Try clearing your search or switching the tag filter.";
    } else {
      els.emptyTitle.textContent = "No notes yet";
      els.emptyDescription.textContent =
        "Create your first note on the left to store it in the local JSON store.";
    }
    return;
  }

  els.emptyState.hidden = true;
  const fragment = document.createDocumentFragment();
  for (const note of filtered) {
    fragment.appendChild(createNoteCard(note));
  }
  els.notesGrid.appendChild(fragment);
}

async function fetchNotes() {
  setStatus("syncing", "Loading...");
  try {
    const data = await apiRequest("/notes", { method: "GET" });
    state.notes = Array.isArray(data.notes) ? data.notes : [];
    updateTagFilterOptions();
    renderNotes();
    setStatus("online", "Connected");
  } catch (err) {
    setStatus("error", "Offline");
    showToast(err.message || "Failed to load notes", true);
  }
}

async function handleCreateNote(event) {
  event.preventDefault();
  showFormError(els.formError, "");

  const title = els.noteTitle.value.trim();
  const content = els.noteContent.value.trim();
  const tag = els.noteTag.value.trim() || "General";
  const colorInput = els.noteForm.querySelector('input[name="color"]:checked');
  const color = colorInput ? colorInput.value : "slate";

  if (!content) {
    showFormError(els.formError, "Please enter note content before saving.");
    els.noteContent.focus();
    return;
  }

  els.saveBtn.disabled = true;
  els.saveBtn.textContent = "Saving...";

  try {
    const { note } = await apiRequest("/notes", {
      method: "POST",
      body: JSON.stringify({ title, content, tag, color }),
    });
    state.notes.unshift(note);
    updateTagFilterOptions();
    renderNotes();
    resetComposer();
    setStatus("online", "Connected");
    showToast("Note saved");
  } catch (err) {
    showFormError(els.formError, err.message);
    setStatus("error", "Error");
  } finally {
    els.saveBtn.disabled = false;
    els.saveBtn.textContent = "Save Note";
  }
}

async function handleDeleteNote(id, buttonEl) {
  buttonEl.disabled = true;
  buttonEl.textContent = "Deleting...";

  try {
    await apiRequest(`/notes/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    state.notes = state.notes.filter((n) => n.id !== id);
    updateTagFilterOptions();
    renderNotes();
    setStatus("online", "Connected");
    showToast("Note deleted");
  } catch (err) {
    buttonEl.disabled = false;
    buttonEl.textContent = "Delete";
    showToast(err.message || "Could not delete note", true);
  }
}

function resetClearAllConfirmation() {
  state.confirmClearAll = false;
  els.clearAllBtn.textContent = "Delete All";
  els.clearAllBtn.classList.remove("btn-danger-solid");
  els.clearAllBtn.classList.add("btn-danger-outline");
}

async function handleClearAll() {
  if (state.notes.length === 0) return;

  if (!state.confirmClearAll) {
    state.confirmClearAll = true;
    els.clearAllBtn.textContent = "Confirm Delete All?";
    els.clearAllBtn.classList.remove("btn-danger-outline");
    els.clearAllBtn.classList.add("btn-danger-solid");
    setTimeout(() => {
      if (state.confirmClearAll) resetClearAllConfirmation();
    }, 3500);
    return;
  }

  els.clearAllBtn.disabled = true;
  try {
    await apiRequest("/notes", { method: "DELETE" });
    state.notes = [];
    updateTagFilterOptions();
    renderNotes();
    showToast("All notes deleted");
  } catch (err) {
    showToast(err.message || "Failed to delete notes", true);
  } finally {
    els.clearAllBtn.disabled = false;
    resetClearAllConfirmation();
  }
}

function openEditModal(note) {
  showFormError(els.editError, "");
  els.editId.value = note.id;
  els.editTitle.value = note.title;
  els.editContent.value = note.content;
  els.editTag.value = note.tag || "General";
  els.editColor.value = note.color || "slate";
  els.editDialog.showModal();
  els.editTitle.focus();
}

function closeEditModal() {
  if (els.editDialog.open) {
    els.editDialog.close();
  }
}

async function handleUpdateNote(event) {
  event.preventDefault();
  showFormError(els.editError, "");

  const id = els.editId.value;
  const title = els.editTitle.value.trim();
  const content = els.editContent.value.trim();
  const tag = els.editTag.value.trim() || "General";
  const color = els.editColor.value;

  if (!content) {
    showFormError(els.editError, "Note content cannot be empty.");
    els.editContent.focus();
    return;
  }

  els.updateBtn.disabled = true;
  els.updateBtn.textContent = "Saving...";

  try {
    const { note } = await apiRequest(`/notes/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify({ title, content, tag, color }),
    });
    state.notes = state.notes.map((n) => (n.id === id ? note : n));
    state.notes.sort(
      (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );
    updateTagFilterOptions();
    renderNotes();
    closeEditModal();
    showToast("Note updated");
  } catch (err) {
    showFormError(els.editError, err.message);
  } finally {
    els.updateBtn.disabled = false;
    els.updateBtn.textContent = "Save Changes";
  }
}

function resetComposer() {
  els.noteForm.reset();
  els.charCount.textContent = "0 / 5000";
  showFormError(els.formError, "");
}

// Event bindings
els.noteForm.addEventListener("submit", handleCreateNote);
els.resetBtn.addEventListener("click", resetComposer);

els.noteContent.addEventListener("input", () => {
  els.charCount.textContent = `${els.noteContent.value.length} / 5000`;
});

els.noteContent.addEventListener("keydown", (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
    event.preventDefault();
    els.noteForm.requestSubmit();
  }
});

els.searchInput.addEventListener("input", (event) => {
  state.search = event.target.value;
  renderNotes();
});

els.tagFilter.addEventListener("change", (event) => {
  state.tag = event.target.value;
  renderNotes();
});

els.clearAllBtn.addEventListener("click", handleClearAll);
els.editForm.addEventListener("submit", handleUpdateNote);
els.closeEditBtn.addEventListener("click", closeEditModal);
els.cancelEditBtn.addEventListener("click", closeEditModal);

// Initial async load
fetchNotes();
