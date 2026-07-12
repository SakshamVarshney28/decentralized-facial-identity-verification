import { useState, useEffect } from "react";

/**
 * JournalApp
 * ----------
 * A local-first personal journal app visible after successful face authentication.
 * Stores notes securely in the browser's localStorage scoped under the user's username.
 */
export default function JournalApp({ username, onLogout }) {
  const localStorageKey = `face_journal_entries_${username}`;
  
  const [entries, setEntries] = useState(() => {
    try {
      const saved = localStorage.getItem(localStorageKey);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedEntry, setSelectedEntry] = useState(null);
  const [isAdding, setIsAdding] = useState(false);

  // Sync to localStorage
  useEffect(() => {
    localStorage.setItem(localStorageKey, JSON.stringify(entries));
  }, [entries, localStorageKey]);

  function handleAddEntry(e) {
    e.preventDefault();
    if (!title.trim() || !content.trim()) return;

    const newEntry = {
      id: Date.now().toString(),
      title: title.trim(),
      content: content.trim(),
      date: new Date().toLocaleDateString(undefined, {
        year: "numeric",
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      }),
    };

    setEntries([newEntry, ...entries]);
    setTitle("");
    setContent("");
    setIsAdding(false);
  }

  function handleDeleteEntry(id, e) {
    e.stopPropagation(); // prevent opening the view modal
    if (confirm("Are you sure you want to delete this journal entry?")) {
      setEntries(entries.filter((entry) => entry.id !== id));
      if (selectedEntry?.id === id) {
        setSelectedEntry(null);
      }
    }
  }

  const filteredEntries = entries.filter(
    (entry) =>
      entry.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      entry.content.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="journal">
      <div className="journal__header">
        <div className="journal__user-info">
          <h2>Welcome back, <span className="highlight">{username}</span></h2>
          <p className="status-text">✓ Authenticated securely via Local Face ID</p>
        </div>
        <button className="btn btn--ghost journal__logout-btn" onClick={onLogout}>
          Logout
        </button>
      </div>

      <div className="journal__actions">
        <div className="journal__search-container">
          <input
            type="text"
            className="journal__search"
            placeholder="Search your notes..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          {searchQuery && (
            <button className="journal__search-clear" onClick={() => setSearchQuery("")}>
              &times;
            </button>
          )}
        </div>
        <button className="btn journal__add-toggle-btn" onClick={() => setIsAdding(!isAdding)}>
          {isAdding ? "Cancel Note" : "New Note"}
        </button>
      </div>

      {isAdding && (
        <form onSubmit={handleAddEntry} className="panel journal__form">
          <h3>Create a New Entry</h3>
          <div className="field">
            <label htmlFor="note-title">Title</label>
            <input
              id="note-title"
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Give your note a title..."
            />
          </div>
          <div className="field">
            <label htmlFor="note-content">What's on your mind?</label>
            <textarea
              id="note-content"
              required
              rows="6"
              className="journal__textarea"
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Start writing..."
            />
          </div>
          <button type="submit" className="btn">
            Save Entry
          </button>
        </form>
      )}

      <div className="journal__content">
        {filteredEntries.length === 0 ? (
          <div className="journal__empty">
            <p className="muted">
              {searchQuery
                ? "No entries match your search."
                : "Your private journal is empty. Create your first note!"}
            </p>
          </div>
        ) : (
          <div className="journal__grid">
            {filteredEntries.map((entry) => (
              <div
                key={entry.id}
                className="journal__card"
                onClick={() => setSelectedEntry(entry)}
              >
                <div className="journal__card-header">
                  <span className="journal__card-date">{entry.date}</span>
                  <button
                    className="journal__card-delete"
                    onClick={(e) => handleDeleteEntry(entry.id, e)}
                    title="Delete Entry"
                  >
                    &minus;
                  </button>
                </div>
                <h4 className="journal__card-title">{entry.title}</h4>
                <p className="journal__card-body">{entry.content}</p>
                <span className="journal__card-more">Read entry &rarr;</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {selectedEntry && (
        <div className="journal__modal-overlay" onClick={() => setSelectedEntry(null)}>
          <div className="journal__modal" onClick={(e) => e.stopPropagation()}>
            <div className="journal__modal-header">
              <div>
                <span className="journal__card-date">{selectedEntry.date}</span>
                <h2>{selectedEntry.title}</h2>
              </div>
              <button className="journal__modal-close" onClick={() => setSelectedEntry(null)}>
                &times;
              </button>
            </div>
            <div className="journal__modal-body">
              {selectedEntry.content.split("\n").map((para, i) => (
                <p key={i}>{para}</p>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
