export function submitOnce(send, identify, newKey = () => crypto.randomUUID()) {
  let pending = null;
  return async (body) => {
    const identity = identify(body);
    if (pending?.identity !== identity) pending = { key: newKey(), identity };
    const reply = await send({ key: pending.key, body });
    pending = null;
    return reply;
  };
}
