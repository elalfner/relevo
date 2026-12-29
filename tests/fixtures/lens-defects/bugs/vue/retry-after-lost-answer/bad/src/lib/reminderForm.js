// State of the "New reminder" screen. `send(key, text)` writes on the server; it rejects when no answer
// arrives, which does not say whether the server saved the reminder.
export function createReminderForm(send, newKey = () => crypto.randomUUID()) {
  let key = newKey();
  let saving = false;
  const form = {
    text: '',
    message: '',
    type(text) {
      // The field is read only while a save is in flight.
      if (saving) return;
      form.text = text;
      form.message = '';
    },
    async save() {
      if (saving || !form.text.trim()) return;
      saving = true;
      try {
        await send(key, form.text);
        key = newKey();
        form.text = '';
        form.message = 'Reminder saved.';
      } catch {
        form.message = 'Could not save. Try again.';
      } finally {
        saving = false;
      }
    },
  };
  return form;
}
