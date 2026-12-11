export function openHistory() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("flamex-chats", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("chats", { keyPath: "id" });
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
}

export function allChats(db) {
  return new Promise((resolve, reject) => {
    const request = db.transaction("chats").objectStore("chats").getAll();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

// Read and change only this turn inside one transaction, including during simultaneous chats in two tabs.
export function saveTurn(db, chat, turn, create) {
  const snapshot = { ...turn };
  return new Promise((resolve, reject) => {
    const tx = db.transaction("chats", "readwrite");
    const store = tx.objectStore("chats");
    const request = store.get(chat.id);
    request.onsuccess = () => {
      const row = request.result ?? (create ? { id: chat.id, title: chat.title, updated: chat.updated, turns: [] } : null);
      if (!row) return;
      const index = row.turns.findIndex(item => item.id === snapshot.id);
      if (index < 0) row.turns.push(snapshot); else row.turns[index] = snapshot;
      row.updated = Math.max(row.updated, chat.updated);
      store.put(row);
    };
    tx.oncomplete = resolve;
    tx.onabort = tx.onerror = () => reject(tx.error);
  });
}

export function eraseChat(db, id) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction("chats", "readwrite");
    tx.objectStore("chats").delete(id);
    tx.oncomplete = resolve;
    tx.onabort = tx.onerror = () => reject(tx.error);
  });
}
