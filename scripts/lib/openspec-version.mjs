// The oldest OpenSpec that Relevo works with, and how its version is read. `go` (preflight.mjs) and `doctor` share both.
// 1.13.2 is the first published release with `taskTrackingConfigured`, which schema-guard.mjs requires.

export const OPENSPEC_MINIMUM = '1.13.2';
export const OPENSPEC_UPGRADE = 'npm install --global @fission-ai/openspec@latest';

/** The first version number in the output of `openspec --version`, without a pre-release suffix; null when there is none. */
export function readOpenspecVersion(output) {
  return String(output ?? '').match(/\d+\.\d+\.\d+/)?.[0] ?? null;
}

/** The installed version when it is older than the minimum, else null. An output with no readable version is not too old. */
export function openspecTooOld(output) {
  const version = readOpenspecVersion(output);
  if (version === null) return null;
  const parts = version.split('.').map(Number);
  const minimum = OPENSPEC_MINIMUM.split('.').map(Number);
  const first = parts.findIndex((part, i) => part !== minimum[i]);
  return first !== -1 && parts[first] < minimum[first] ? version : null;
}
