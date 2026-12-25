const CHAT_PREFIX = "facilix-chat-facility-chat-";

/** Moves saved chats to their new names. Delete this file and its import after January 25, 2027. */
export function renameStorage() {
  try {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith(CHAT_PREFIX)) {
        const name = `facilix.chat.${key.slice(CHAT_PREFIX.length)}`;
        const chat = localStorage.getItem(key);
        if (chat !== null && localStorage.getItem(name) === null) localStorage.setItem(name, chat);
        localStorage.removeItem(key);
      } else if (key === "theme" || key.startsWith("facilix.show-all-facilities.")) {
        localStorage.removeItem(key);
      }
    }
  } catch {
    // A browser that blocks storage has nothing to move.
  }
}
