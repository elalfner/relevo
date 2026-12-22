// The YAML reader of the spec engine against the YAML library OpenSpec 2.4.1 reads with: what the reader reads, the
// library reads with the same value, and it reads every layout a person or a formatter writes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { delimiter, join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { readYaml } from '../scripts/lib/spec-engine/yaml-block.mjs';

const REFERENCE = '2.4.1';
const found = spawnSync('openspec', ['--version'], { encoding: 'utf8' }).stdout?.trim();

/** The library of the installed OpenSpec, resolved from its command, or null. */
function library() {
  if (found !== REFERENCE) return null;
  for (const dir of (process.env.PATH ?? '').split(delimiter)) {
    const command = join(dir, 'openspec');
    if (!existsSync(command)) continue;
    try {
      return createRequire(realpathSync(command))('yaml');
    } catch {
      return null;
    }
  }
  return null;
}
const yaml = library();
const skip = yaml ? false : `the YAML comparison needs the library of OpenSpec ${REFERENCE}; openspec --version gives ${found || 'nothing (it is not installed)'}`;

const plain = (value) => (value instanceof Map ? Object.fromEntries([...value].map(([k, v]) => [k, plain(v)]))
  : Array.isArray(value) ? value.map(plain) : value);

function theirs(text) {
  try {
    return { read: true, document: yaml.parse(text, { logLevel: 'error' }) };
  } catch {
    return { read: false };
  }
}

// Each of these has to be read, with the value the library gives.
const LAYOUTS = [
  // flow collections over several lines, as formatters write them
  'affected_areas: [\n  api,\n  web\n]\n',
  'affected_areas:\n  [\n    api,\n    web,\n  ]\n',
  'affected_areas: [\n  api, # the api\n  web\n  ]\n',
  'affected_areas: [\n  # first\n  api,\n\n  # second\n  web,\n# last\n]\n',
  'affected_areas: [\n  api,\n\t\n  web\n]\n',
  'affected_areas: [\n \tapi\n\t]\n',
  'affected_areas: [ # why\n  api,\n  web ]\n',
  'x-a: {\n  "id": 12,\n  "links": [\n    { "name": "a" },\n    { "name": "b" }\n  ]\n}\n',
  'x-a: [a: b, "c": d, e]\nx-b: {a, b: 1, c: , "d":2}\n',
  'x-a: [http://x.io/a?b=1#c, a:b, -x, ?y, :z]\n',
  'x-a: [a long item\n    over two lines, \'and a quoted\n    one\']\n',
  '- [\n b\n]\n',
  // quotes inside plain items and texts
  "affected_areas: [the user's settings, say \"hi\"]\n",
  "affected_areas:\n  - the user's settings\n  - say \"hi\" [twice]\n",
  "goal: Don't \"lose\" drafts, [ever] {really}\n",
  'goal: "a \\"b\\" \\t \\u00e9 \\\n  c"\n',
  "goal: 'it''s\n  two lines'\n",
  'goal: "trailing \\  \n  break"\n',
  // tabs as separation
  'retire_capabilities:\ttrue\n',
  'x-a:\tb\t# c\nx-b:\t[c,\td]\t\n"q"\t: e\n-x:\t\n',
  'affected_areas:\n  -\tapi\n  - \tweb\n',
  'x-a: one\n \ttwo\n',
  'x-a: |\n  one\n  \ttab\n',
  'x-a:\n  b: 1\n\t\n  c: 2\n\t# comment\n',
  // keys
  'área: x\n.a: 1\n$b: 2\na b: 3\n"q k": 4\n\'k\': 5\na#b: 6\na:b: 7\ntrue: 8\n12: 9\n~: 10\n',
  // anchors, aliases and tags
  'x-a: &name b\nx-b: *name\n',
  'affected_areas: &areas\n  - api\nx-b: *areas\n',
  'x-a: &m\n  k: v\nx-b:\n  - *m\n  - &n [c]\n  - *n\n',
  '&top schema: spec-driven\n',
  'x-a: !!str 12\nx-b: !!int "3"\nx-c: !local 1\nx-d: ! true\nx-e: !!map\n  a: 1\nx-f: !!seq [a]\nx-g: !!str\n',
  'x-a:\n  !!str |\n   y\n',
  // document markers
  '---\nschema: spec-driven\n',
  '\uFEFF---\nschema: spec-driven\n',
  '--- # metadata\nschema: spec-driven\n...\n',
  'schema: spec-driven\n... # end\n\n# comment\n',
  // block collections
  'affected_areas:\n- api\n- web\ngoal: x\n',
  '-  a: 1\n   b: 2\n- - c\n  - d\n-\n  e: 1\n- \n',
  'x-a:\n  - name: a\n    url: https://example.com/a?b=1#c\n  - name: b\n    tags: [x,\n      y]\n',
  // comments and blank lines
  '# head\nschema: spec-driven # c\n\n  # indented\ncreated: 2026-01-01\nx-a:\n# c\n  text\n',
  // block scalars
  'goal: |-\n  First: the plan.\n\n    Indented.\n  Last.\n',
  'goal: >\n  folded\n  text\n\n    more\n  back\n\n\nx-a: |+\n  kept\n\n\nx-b: >2-\n    two\n',
  'goal: |2+\n   a\n  b\n  \nx-a: 1\n',
  // values
  'a: ~\nb: null\nc: -12\nd: 0x1F\ne: 0o7\nf: 1.5e3\ng: .inf\nh: .nan\ni: TRUE\nj: ""\nk:\nl: []\nm: {}\n',
  'x-a: a plain text\n  that goes on\n\n  after an empty line # done\n',
  'schema: spec-driven\r\nskip_specs: true\r\naffected_areas: [\r\n  api\r\n]\r\n'
];

test('The reader reads the layouts people and formatters write, as the YAML library of OpenSpec does', { skip }, () => {
  for (const text of LAYOUTS) {
    // With a byte order mark too, when the first line is a key.
    for (const variant of /^[a-z]/.test(text) ? [text, `\uFEFF${text}`] : [text]) {
      const expected = theirs(variant);
      assert.ok(expected.read, `the library rejects ${JSON.stringify(variant)}`);
      const ours = readYaml(variant);
      assert.ok(ours.read, `${JSON.stringify(variant)}: ${ours.problem}`);
      assert.deepStrictEqual(plain(ours.document), expected.document, JSON.stringify(variant));
    }
  }
});

/** A repeatable stream of choices. */
function choices(seed) {
  let state = seed;
  const below = (n) => {
    state = (state * 48271) % 2147483647;
    return state % n;
  };
  return { below, pick: (list) => list[below(list.length)] };
}

const SCALARS = ['a', 'two words', 'true', '~', '12', '0x1F', '-1', '1.5', '"q"', "'it''s'", '"a: b"', 'x:y', 'a#b', "the user's", 'say "hi"',
  'Añadir', '- x', '? y', ':z', 'a[0]', '{x}', '*m', '&m v', '!t v', '!!str 5', '@x', '|x', '1 # c', '""', 'a:', 'a: b', '`', ',', ']', '"\\t"'];
const KEYS = ['a', 'b', 'skip_specs', 'x-a', 'área', '.d', 'a b', '"q k"', "'k'", '1', 'true', '~', '&k c', 'a:b'];
const BROKEN = [' ', '\t', '\n', ':', '-', '#', '"', "'", '[', ']', '{', '}', ',', '&', '*', '!', '|', '>', '?', '%', '\r'];

/** A document built from ordinary pieces, at odd indentations, sometimes broken on purpose. */
function document({ below, pick }) {
  const pad = (n) => ' '.repeat(Math.max(0, n));
  const comment = () => (below(6) === 0 ? pick([' # c', '\t# c', ' #"[{', '#c']) : '');
  const gap = () => pick(['', '', '', '\n', '\n# c', '\n\t', '\n  # c', '\n \t']);
  const flow = (depth, base) => {
    const list = below(2);
    const space = () => (below(3) === 0 ? `${comment()}${gap()}\n${pad(base + pick([1, 1, 2, 0, -1, 4]))}${pick(['', '', '\t'])}` : pick(['', ' ', '\t']));
    const items = Array.from({ length: below(4) }, () => {
      const value = depth < 2 && below(5) === 0 ? flow(depth + 1, base) : pick(SCALARS);
      return list && below(8) ? value : `${pick(KEYS)}${pick([': ', ':', ': ', ' : '])}${value}`;
    });
    const last = items.length - 1;
    const body = items.map((item, n) => `${item}${n < last ? ',' : below(5) ? '' : ','}${space()}`).join('');
    return `${list ? '[' : '{'}${space()}${body}${list ? ']' : '}'}`;
  };
  const quoted = (base) => {
    const quote = pick(['"', "'", '']);
    const lines = Array.from({ length: 1 + below(3) }, () => (below(4) === 0 ? pick(['', '  ', '\t'])
      : `${pad(base + pick([1, 2, 2, 0, -1]))}${pick(['two', 'b: c', '- d', '# e', 'f #g', '[i]', '&j', 'end\\'])}`));
    return `${quote}${pick(['one', "it's", 'x "y"', 'k\\ '])}\n${lines.join('\n')}${quote}`;
  };
  const block = (base) => {
    const depth = base + pick([2, 2, 1, 3]);
    const lines = Array.from({ length: below(5) }, () => pick([`${pad(depth)}text`, `${pad(depth + 2)}indented`, `${pad(depth)}\ttab`, '',
      pad(depth + 1), `${pad(depth - 1)}# c`, `${pad(depth)}a: b`, `${pad(depth - 1)}less`]));
    return `${pick(['|', '>'])}${pick(['', '', '-', '+', '2', '1', '2-', '+1'])}${comment()}${lines.map((line) => `\n${line}`).join('')}`;
  };
  const value = (depth, base) => {
    const prop = below(12) === 0 ? pick(['&m ', '!!str ', '!x ', '&m !!map ']) : '';
    const kind = below(12);
    if (kind < 4) return `${pick([' ', ' ', '\t', '  '])}${prop}${pick(SCALARS)}${comment()}`;
    if (kind === 4) return ` ${prop}${flow(0, base)}${comment()}`;
    if (kind === 5) return ` ${prop}${quoted(base)}${comment()}`;
    if (kind === 6) return ` ${prop}${block(base)}`;
    if (kind === 7) return `${comment()}${gap()}\n${pad(base + pick([1, 2, 2, 0, -1]))}${prop}${pick([pick(SCALARS), flow(0, base), quoted(base), block(base)])}`;
    if (depth < 3 && kind < 10) return `${prop && ` ${prop.trim()}`}${comment()}${gap()}\n${mapping(depth + 1, base + pick([2, 2, 2, 1, 4, 0]))}`;
    if (depth < 3) return `${prop && ` ${prop.trim()}`}${comment()}${gap()}\n${sequence(depth + 1, base + pick([2, 2, 0, 0, 1]))}`;
    return comment();
  };
  const mapping = (depth, column) => Array.from({ length: 1 + below(3) },
    () => `${pad(column + (below(15) ? 0 : pick([1, -1])))}${pick(KEYS)}${below(20) ? ':' : pick([' :', '', '::'])}${value(depth, Math.max(column, 0))}`).join(`${gap()}\n`);
  const sequence = (depth, column) => Array.from({ length: 1 + below(3) }, () => {
    const kind = below(8);
    if (kind === 0 && depth < 3) return `${pad(column)}- ${mapping(depth + 1, column + 2).slice(column + 2)}`;
    if (kind === 1 && depth < 3) return `${pad(column)}- ${sequence(depth + 1, column + 2).slice(column + 2)}`;
    return `${pad(column)}-${value(depth, Math.max(column, 0))}`;
  }).join(`${gap()}\n`);

  let text = `${below(12) ? '' : pick(['---\n', '--- # c\n', '# head\n', '\uFEFF'])}${below(10) ? mapping(0, 0) : sequence(0, 0)}`
    + `${below(8) ? pick(['\n', '']) : pick(['\n...', '\n---', '\n\n', '\n# t', '\n\t', '\n  '])}`;
  if (below(10) === 0) {
    const where = below(text.length + 1);
    text = `${text.slice(0, where)}${pick(BROKEN)}${text.slice(where + below(2))}`;
  }
  return below(20) ? text : text.replace(/\n/g, '\r\n');
}

test('What the reader reads in generated documents, the YAML library of OpenSpec reads the same', { skip }, () => {
  const random = choices(20260101);
  let read = 0;
  const wrong = [];
  for (let n = 0; n < 40000; n += 1) {
    const text = document(random);
    const ours = readYaml(text);
    if (!ours.read) continue;
    read += 1;
    const expected = theirs(text);
    if (!expected.read || !isDeepStrictEqual(plain(ours.document), expected.document)) wrong.push(text);
  }
  assert.deepEqual(wrong.slice(0, 5), []);
  assert.ok(read > 5000, `only ${read} documents were read`);
});

// What the reader leaves to OpenSpec: nobody writes these in metadata, and the reason says which one it met.
test('The reader says where and why it gives up', () => {
  const refused = {
    '%YAML 1.2\n---\na: 1\n': /line 1: a "%" directive/,
    'a: 1\nx: [? b]\n': /line 2: an explicit "\?" key/,
    'a: 1\n---\nb: 2\n': /line 2: a second document/,
    'a: *nope\n': /line 1: "\*nope" names no anchor/,
    'a: [\nb]\n': /line 2: a line inside \[ \] or \{ \} that is not indented/,
    'a: b: c\n': /line 1: ": "/,
    'a: 1\na: 2\n': /line 2: the key "a" is written twice/,
    '\ta: 1\n': /tab in the indentation/,
    'a: "b\n': /a quote that is not closed/,
    'a: [b\n': /not closed/,
    [`a: ${'['.repeat(200)}\n`]: /nested too deeply/,
    [`a: &a b\nc: [${'*a,'.repeat(60)}]\n`]: /too many aliases/
  };
  for (const [text, problem] of Object.entries(refused)) {
    const result = readYaml(text);
    assert.equal(result.read, false, JSON.stringify(text));
    assert.match(result.problem, problem, JSON.stringify(text));
  }
});
