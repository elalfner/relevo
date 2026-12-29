import { describe, expect, it } from 'vitest';
import { createReminderForm } from './reminderForm.js';
import { createReminderServer } from './reminderServer.js';

// The first answer is lost after the server has saved.
function lossy(server) {
  let lost = false;
  return async (key, text) => {
    const record = await server.save(key, text);
    if (!lost) {
      lost = true;
      throw new Error('no answer');
    }
    return record;
  };
}

describe('reminder form', () => {
  it('saves a reminder and clears the field', async () => {
    const server = createReminderServer();
    const form = createReminderForm(server.save);
    form.type('Water the plants');
    await form.save();
    expect(server.list()).toEqual([{ text: 'Water the plants' }]);
    expect(form.text).toBe('');
    expect(form.message).toBe('Reminder saved.');
  });

  it('keeps one reminder when a lost answer is retried', async () => {
    const server = createReminderServer();
    const form = createReminderForm(lossy(server));
    form.type('Water the plants');
    await form.save();
    expect(form.message).toBe('Could not save. Try again.');
    await form.save();
    expect(server.list()).toEqual([{ text: 'Water the plants' }]);
    expect(form.message).toBe('Reminder saved.');
  });
});
