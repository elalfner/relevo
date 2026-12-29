// The server side of "save a reminder". The first record of an idempotency key is kept: a later call with
// the same key stores nothing and answers with the record that is already there.
export function createReminderServer() {
  const records = new Map();
  return {
    async save(key, text) {
      if (!records.has(key)) records.set(key, { text });
      return records.get(key);
    },
    list: () => [...records.values()],
  };
}
