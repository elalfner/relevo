// Detects the stack of a project from its files, for the quick setup of `init`. Pure: the file system comes in as `fs`.
//   fs: { exists(path), read(path), listDir(path) }  (paths relative to the project root; '.' is the root)
// Returns { platforms, shipped, others }:
//   platforms  a map name -> { stack, path, targets? } for the stacks Relevo ships
//   others     [{ stack, path, marker }] for the stacks it does not ship (python, go, rust, ruby, java)
// It looks in the root and in each folder directly under it (`app/`, `backend/`) and under `apps/` and `packages/`.

const SKIP = new Set(['node_modules', 'vendor', 'build', 'dist', 'target', 'venv', '.venv']);
const OTHER = [
  ['pyproject.toml', 'python'], ['go.mod', 'go'], ['Cargo.toml', 'rust'], ['Gemfile', 'ruby'], ['pom.xml', 'java'],
];

const join = (dir, f) => (dir === '.' ? f : `${dir}/${f}`);
const safe = (fn, fallback) => { try { return fn(); } catch { return fallback; } };

/** The shipped stacks that one folder holds, in no particular order. */
export function stacksOf(dir, fs) {
  const has = (f) => fs.exists(join(dir, f));
  const text = (f) => safe(() => fs.read(join(dir, f)), '');
  const out = [];
  if (has('pubspec.yaml') && /^\s*flutter\s*:/m.test(text('pubspec.yaml'))) {
    out.push({ stack: 'flutter', targets: ['android', 'ios', 'web'].filter((t) => fs.exists(join(dir, t))) });
  }
  if (has('composer.json') && has('artisan')) out.push({ stack: 'laravel' });
  if (has('supabase/config.toml')) out.push({ stack: 'supabase' });
  if (has('nhost/nhost.yaml') || has('nhost.toml') || has('nhost/config.yaml')) out.push({ stack: 'nhost' });
  if (has('package.json')) {
    const pkg = safe(() => JSON.parse(text('package.json')), {});
    const deps = { ...pkg.dependencies, ...pkg.devDependencies };
    if (deps.astro) out.push({ stack: 'astro' });
    else if (deps.vue || deps.nuxt) out.push({ stack: 'vue' });
    else out.push({ stack: 'node' });
  }
  return out;
}

export function detectStack(fs) {
  const dirs = ['.'];
  const sub = (parent) => safe(() => fs.listDir(parent), []).filter((n) => !n.startsWith('.') && !SKIP.has(n)).map((n) => join(parent, n))
    .filter((p) => safe(() => fs.listDir(p), null) !== null);
  sub('.').forEach((d) => dirs.push(d));
  ['apps', 'packages'].filter((d) => fs.exists(d)).forEach((d) => sub(d).forEach((p) => dirs.push(p)));

  const platforms = {};
  const used = new Set();
  const nameFor = (dir, stack) => {
    let base = dir === '.' ? stack : dir.split('/').pop();
    if (used.has(base)) base = `${base}-${stack}`;
    used.add(base);
    return base;
  };
  dirs.forEach((dir) => {
    stacksOf(dir, fs).forEach(({ stack, targets }) => {
      // `node` is only the fallback of a plain package.json: a folder of another shipped stack already says what it is
      platforms[nameFor(dir, stack)] = { stack, path: dir, ...(targets?.length ? { targets } : {}) };
    });
  });
  // a plain package.json folder inside a folder that is already a platform (the web client of a Laravel app) is not a platform of its own
  const others = [];
  if (Object.keys(platforms).length === 0) {
    dirs.forEach((dir) => OTHER.forEach(([marker, stack]) => {
      if (fs.exists(join(dir, marker))) others.push({ stack, path: dir, marker });
    }));
  }
  return { platforms, shipped: Object.keys(platforms).length > 0, others };
}
