// Starlight Prospector — discovery log: DOM list plus an in-memory mirror.

const MAX_ENTRIES = 30;

/** Wrap an <ol> element; entries are newest first in both DOM and memory. */
export function createLog(listElement) {
  const entries = [];

  return {
    entries,

    add(text, kind) {
      const entry = { text, kind: kind || 'info' };
      entries.unshift(entry);
      if (entries.length > MAX_ENTRIES) entries.length = MAX_ENTRIES;

      if (listElement) {
        const item = document.createElement('li');
        item.className = 'log-' + entry.kind;
        item.textContent = text;
        listElement.prepend(item);
        while (listElement.children.length > MAX_ENTRIES) {
          listElement.removeChild(listElement.lastElementChild);
        }
      }
    },
  };
}
