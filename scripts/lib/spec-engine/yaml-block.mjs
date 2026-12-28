// The YAML of .openspec.yaml, openspec/config.yaml and a schema.yaml, read without a library, the way the YAML 1.2 parser
// of OpenSpec reads it: block and flow collections, plain, quoted and block scalars, comments, tabs as separation,
// anchors, aliases, tags and document markers. It gives up, saying where and why, on what that parser rejects and on what
// a person would practically never write (explicit "?" keys, "%" directives, a collection as a key, custom tag handles).
// The folding of multi-line and block texts follows the yaml library (ISC, Copyright Eemeli Aro); see NOTICE.

class Unreadable extends Error {}

const NUMBER = /^([-+]?[0-9]+|0o[0-7]+|0x[0-9a-fA-F]+|[-+]?(\.[0-9]+|[0-9]+(\.[0-9]*)?)([eE][-+]?[0-9]+)?)$/;
const INFINITE = /^[-+]?\.(inf|Inf|INF)$/;
const NOT_A_NUMBER = /^\.(nan|NaN|NAN)$/;
const WORDS = new Map([['', null], ['~', null], ['null', null], ['Null', null], ['NULL', null],
  ['true', true], ['True', true], ['TRUE', true], ['false', false], ['False', false], ['FALSE', false]]);
const ESCAPE = /\\(x[0-9a-fA-F]{2}|u[0-9a-fA-F]{4}|U[0-9a-fA-F]{8}|[\s\S]?)/g;
const ESCAPED = { 0: '\0', a: '\x07', b: '\b', t: '\t', '\t': '\t', n: '\n', v: '\v', f: '\f', r: '\r', e: '\x1b', ' ': ' ', '"': '"', '/': '/', '\\': '\\', N: '\x85', _: '\xa0', L: '\u2028', P: '\u2029' };
const MAX_DEPTH = 100;
const MAX_ALIASES = 50;

// YAML knows only these as white space; a no-break space, say, is part of a text.
const isSpace = (c) => c === ' ' || c === '\t';
const isEnd = (c) => c === undefined || c === '\n' || isSpace(c);
const isFlowSign = (c) => c === ',' || c === '[' || c === ']' || c === '{' || c === '}';
const trimStart = (text) => text.replace(/^[ \t]+/, '');
const trimEnd = (text) => text.replace(/(?<![ \t])[ \t]+$/, '');

function resolve(text) {
  if (WORDS.has(text)) return WORDS.get(text);
  if (NUMBER.test(text)) return Number(text);
  if (INFINITE.test(text)) return text.startsWith('-') ? -Infinity : Infinity;
  return NOT_A_NUMBER.test(text) ? Number.NaN : text;
}

/** The lines of a multi-line scalar as one text: a break is a space, each empty line a newline. */
function fold(pieces, quote) {
  let out = pieces[0];
  let empty = 0;
  for (let n = 1; n < pieces.length; n += 1) {
    if (pieces[n] === '' && n < pieces.length - 1) {
      empty += 1;
      continue;
    }
    // In double quotes a backslash at the end of a line joins the next one to it.
    const joined = quote === '"' && /(?<!\\)(\\\\)*\\$/.test(out);
    out = `${joined ? out.slice(0, -1) : out}${empty ? '\n'.repeat(empty) : joined ? '' : ' '}${pieces[n]}`;
    empty = 0;
  }
  return out;
}

/** The value of a block scalar from its lines, each as its leading spaces and the rest. */
function blockText(lines, indent, folded, chomp) {
  let end = lines.length;
  while (end > 0 && lines[end - 1].content === '') end -= 1;
  if (end === 0) return '';
  const start = lines.findIndex((line) => line.content !== '');
  // Empty lines with more spaces than the text belong to it, unless they trail with no more than its first line has.
  const first = lines[start].spaces;
  for (let n = lines.length - 1; n >= end; n -= 1) {
    if (lines[n].spaces > indent && (chomp === '+' || lines[n].spaces > first)) {
      end = n + 1;
      break;
    }
  }
  const extra = (line) => ' '.repeat(Math.max(0, line.spaces - indent));
  let value = lines.slice(0, start).map((line) => `${extra(line)}\n`).join('');
  let separator = '';
  let previousIndented = false;
  for (const line of lines.slice(start, end)) {
    const { content } = line;
    if (!folded) {
      value += separator + extra(line) + content;
      separator = '\n';
    } else if (line.spaces > indent || content.startsWith('\t')) {
      if (separator === ' ') separator = '\n';
      else if (!previousIndented && separator === '\n') separator = '\n\n';
      value += separator + extra(line) + content;
      separator = '\n';
      previousIndented = true;
    } else if (content === '') {
      if (separator === '\n') value += '\n';
      else separator = '\n';
    } else {
      value += separator + content;
      separator = ' ';
      previousIndented = false;
    }
  }
  if (chomp === '-') return value;
  if (chomp !== '+') return `${value}\n`;
  for (const line of lines.slice(end)) value += `\n${extra(line)}`;
  return value.endsWith('\n') ? value : `${value}\n`;
}

/** Reads one document; every method that reads a node leaves `at` after it, at the start of the next line or in a flow. */
function reader(text) {
  let at = 0;
  let depth = 0;
  let aliases = 0;
  const anchors = new Map();

  const fail = (why) => {
    throw new Unreadable(`line ${text.slice(0, at).split('\n').length}: ${why}`);
  };
  const lineStart = (from) => (from === 0 ? 0 : text.lastIndexOf('\n', from - 1) + 1);
  const column = (from) => from - lineStart(from);
  const lineEnd = (from) => {
    const found = text.indexOf('\n', from);
    return found < 0 ? text.length : found;
  };
  const isMarker = (from) => (text.startsWith('---', from) || text.startsWith('...', from)) && isEnd(text[from + 3]) && column(from) === 0;
  const isItem = (from) => text[from] === '-' && isEnd(text[from + 1]);
  const skipSpaces = () => {
    while (isSpace(text[at])) at += 1;
  };
  const atLineEnd = () => text[at] === undefined || text[at] === '\n' || (text[at] === '#' && isEnd(text[at - 1]));
  const endLine = () => {
    skipSpaces();
    if (!atLineEnd()) fail(text[at] === '#' ? 'a "#" with no space before it' : 'something follows a value on its line');
    at = Math.min(lineEnd(at) + 1, text.length);
  };

  /** The first content at or after the line that starts at `at`, without moving. */
  function nextContent() {
    for (let from = at; from < text.length; from = lineEnd(from) + 1) {
      let spaces = from;
      while (text[spaces] === ' ') spaces += 1;
      let first = spaces;
      while (isSpace(text[first])) first += 1;
      if (first < text.length && text[first] !== '\n' && text[first] !== '#') {
        return { at: first, col: spaces - from, tabbed: first !== spaces, marker: isMarker(first) };
      }
    }
    return null;
  }

  function properties(inFlow) {
    const found = { anchor: null, tag: null, any: false };
    for (;;) {
      const pattern = text[at] === '&' ? /&[^ \t\n,[\]{}]+/y : text[at] === '!' ? /![\w\-#;/?:@&=+$.!~*'()]*/y : null;
      if (pattern === null) return found;
      pattern.lastIndex = at;
      const match = pattern.exec(text)?.[0] ?? fail('an "&" with no name');
      const kind = match[0] === '&' ? 'anchor' : 'tag';
      if (found[kind] !== null) fail(`two ${kind}s on one value`);
      found[kind] = kind === 'anchor' ? match.slice(1) : match;
      found.any = true;
      at += match.length;
      if (!isEnd(text[at]) && !(inFlow && ',]}'.includes(text[at]))) fail('an anchor or a tag with no space after it');
      skipSpaces();
    }
  }

  /** The anchor and tag of a value written in two places, one of each at most. */
  function merge(first, more) {
    if ((more.anchor !== null && first.anchor !== null) || (more.tag !== null && first.tag !== null)) fail('two anchors or tags on one value');
    return { anchor: first.anchor ?? more.anchor, tag: first.tag ?? more.tag, any: first.any || more.any };
  }

  /** What a tag makes of a value; `value` is the text of a scalar, or the collection. */
  function tagged(tag, kind, value) {
    if (tag === null) return kind === 'plain' ? resolve(value) : value;
    const scalar = kind !== 'map' && kind !== 'seq';
    const raw = kind === 'empty' ? '' : value;
    if (!tag.startsWith('!!')) {
      if (tag.startsWith('!<') || tag.indexOf('!', 1) >= 0) fail('a tag of a form this engine does not read');
      return raw;
    }
    const name = tag.slice(2);
    if ((name === 'str' && scalar) || (name === kind)) return raw;
    if (scalar) {
      const resolved = resolve(raw);
      const matches = { null: resolved === null, bool: typeof resolved === 'boolean', int: Number.isInteger(resolved), float: typeof resolved === 'number' };
      if (Object.hasOwn(matches, name) && matches[name]) return resolved;
    }
    return fail(`the tag "${tag}" on this value`);
  }

  /** A node with its anchor and tag. */
  function node({ anchor, tag }, kind, read) {
    const used = aliases;
    const pending = { pending: true };
    if (anchor !== null) anchors.set(anchor, pending);
    const value = tagged(tag, kind, read());
    // An anchor of the same name written inside this node is the later one.
    if (anchor !== null && anchors.get(anchor) === pending) anchors.set(anchor, { value, nested: aliases !== used });
    return value;
  }

  function alias() {
    const pattern = /\*[^ \t\n,[\]{}]+/y;
    pattern.lastIndex = at;
    const match = pattern.exec(text)?.[0] ?? fail('a "*" with no name');
    const found = anchors.get(match.slice(1));
    if (found === undefined || found.pending) fail(`"${match}" names no anchor written before it`);
    aliases += 1;
    // Aliases of aliases grow without bound; the YAML library stops them too.
    if (found.nested || aliases > MAX_ALIASES) fail('too many aliases');
    at += match.length;
    return found.value;
  }

  function deeper(read) {
    depth += 1;
    if (depth > MAX_DEPTH) fail('collections nested too deeply');
    const value = read();
    depth -= 1;
    return value;
  }

  const plainStarts = (inFlow) => {
    const c = text[at];
    if (c === undefined || c === '\n' || ',[]{}#&*!|>\'"%@`'.includes(c)) return false;
    return !'-?:'.includes(c) || !(isEnd(text[at + 1]) || (inFlow && isFlowSign(text[at + 1])));
  };

  /** The plain text of this line, up to a comment, a ": " or, in a flow, a bracket or comma. */
  function segment(inFlow) {
    let end = at;
    for (let from = at; from < text.length && text[from] !== '\n'; from += 1) {
      const c = text[from];
      if (c === ':' && (isEnd(text[from + 1]) || (inFlow && isFlowSign(text[from + 1])))) break;
      if ((c === '#' && isSpace(text[from - 1])) || (inFlow && isFlowSign(c))) break;
      if (!isSpace(c)) end = from + 1;
    }
    const out = text.slice(at, end);
    at = end;
    return out;
  }

  /** Where the next line of a scalar that goes on starts its text, past the empty lines; null when it does not go on. */
  function continuation(from, parent) {
    let empty = 0;
    for (let line = from; line < text.length; line = lineEnd(line) + 1) {
      let first = line;
      while (text[first] === ' ') first += 1;
      if (text[first] !== '\n') {
        if (first - line <= parent || isMarker(line)) return null;
        while (isSpace(text[first])) first += 1;
        if (text[first] !== '\n') return first >= text.length || text[first] === '#' ? null : { first, empty };
      }
      empty += 1;
    }
    return null;
  }

  function blockPlain(parent) {
    if (!plainStarts(false)) fail('a value that starts with a character YAML reserves');
    const pieces = [segment(false)];
    for (;;) {
      skipSpaces();
      if (text[at] === ':') fail('": " or a final ":" inside a text that is not quoted');
      const commented = text[at] === '#';
      at = Math.min(lineEnd(at) + 1, text.length);
      const next = commented ? null : continuation(at, parent);
      if (next === null) return fold(pieces);
      at = next.first;
      pieces.push(...Array(next.empty).fill(''), segment(false));
    }
  }

  function flowPlain(parent) {
    if (!plainStarts(true)) fail('an item that is empty or starts with a character YAML reserves');
    const pieces = [segment(true)];
    for (;;) {
      skipSpaces();
      if (text[at] !== '\n') return fold(pieces);
      const next = continuation(at + 1, parent);
      if (next === null) return fold(pieces);
      const c = text[next.first];
      if (isFlowSign(c) || (c === ':' && (isEnd(text[next.first + 1]) || isFlowSign(text[next.first + 1])))) return fold(pieces);
      at = next.first;
      pieces.push(...Array(next.empty).fill(''), segment(true));
    }
  }

  /** A quoted scalar; every line it goes on has to be indented or empty. */
  function quoted(parent) {
    const quote = text[at];
    let end = at + 1;
    for (; end < text.length; end += 1) {
      if (quote === '"' && text[end] === '\\') end += 1;
      else if (text[end] === quote) {
        if (quote !== "'" || text[end + 1] !== "'") break;
        end += 1;
      }
    }
    if (text[end] !== quote) fail('a quote that is not closed');
    const lines = text.slice(at + 1, end).split('\n');
    const pieces = lines.map((line, n) => {
      const spaces = line.length - line.replace(/^ +/, '').length;
      const empty = spaces === line.length && n < lines.length - 1;
      if (n > 0 && !empty && (spaces <= parent || /^(---|\.\.\.)([ \t]|$)/.test(line))) fail('a quoted text whose next line is not indented');
      const started = n === 0 ? line : trimStart(line);
      if (quote === '"' && n < lines.length - 1 && /(?<!\\)(\\\\)*\\$/.test(line) && trimStart(lines[n + 1]) === '' && n + 1 < lines.length - 1) fail('a "\\" at the end of a line that an empty line follows');
      if (n === lines.length - 1) return started;
      // A white space that a backslash escapes stays.
      const ended = trimEnd(started);
      const escaped = quote === '"' && /(?<!\\)(\\\\)*\\$/.test(ended) && ended.length < started.length;
      return escaped ? started.slice(0, ended.length + 1) : ended;
    });
    at = end + 1;
    const folded = fold(pieces, quote);
    if (quote === "'") return folded.replace(/''/g, "'");
    return folded.replace(ESCAPE, (all, code) => {
      if (code.length > 1) {
        const point = Number.parseInt(code.slice(1), 16);
        return point <= 0x10ffff ? String.fromCodePoint(point) : fail('an escape past the last character');
      }
      return Object.hasOwn(ESCAPED, code) ? ESCAPED[code] : fail(`the unknown escape "\\${code}"`);
    });
  }

  function block(parent) {
    const header = /([|>])([1-9])?([+-])?([1-9])?(?=[ \t\n]|$)/y;
    header.lastIndex = at;
    const [all, style, before, chomp, after] = header.exec(text) ?? fail('a "|" or ">" followed by something else');
    if (before && after) fail('two indentation digits');
    at += all.length;
    endLine();
    const digit = before ?? after;
    let indent = digit ? Math.max(parent, 0) + Number(digit) : null;
    let leading = 0;
    const lines = [];
    while (at < text.length) {
      const line = text.slice(at, lineEnd(at));
      const spaces = line.length - line.replace(/^ +/, '').length;
      if (spaces === line.length) {
        if (indent === null) leading = Math.max(leading, spaces);
      } else if (indent === null) {
        if (spaces <= parent || isMarker(at)) {
          if (line[spaces] === '\t') fail('a tab where a block of text has to be indented');
          break;
        }
        if (leading > spaces || line[spaces] === '\t') fail('a tab or a shorter indent at the start of a block of text');
        indent = spaces;
      } else if (spaces < indent || isMarker(at)) {
        if (line[spaces] === '\t' || (spaces > parent && line[spaces] !== '#')) fail('a line of a block of text indented less than its first one');
        break;
      }
      lines.push({ spaces, content: line.slice(spaces) });
      at = Math.min(at + line.length + 1, text.length);
    }
    // The break of the last line: what "+" keeps after the text.
    if (lines.length > 0 && text[at - 1] === '\n') lines.push({ spaces: 0, content: '' });
    if (chomp === '+' && lines.length > 0 && lines.every((line) => line.content === '')) fail('a "+" block of text with nothing but empty lines');
    return blockText(lines, indent ?? leading, style === '>', chomp);
  }

  /** The white space, comments and line breaks inside a flow collection; says whether a line ended. */
  function flowSpace(parent, level) {
    let indent = null;
    let commented = false;
    for (;;) {
      skipSpaces();
      if (text[at] === '#') {
        if (!isEnd(text[at - 1])) fail('a "#" with no space before it');
        commented = true;
        at = lineEnd(at);
      }
      if (text[at] !== '\n') break;
      at += 1;
      const from = at;
      while (text[at] === ' ') at += 1;
      indent = at - from;
    }
    if (indent === null) return false;
    // The YAML library rejects some of these: refuse them all.
    if (commented && text[at] === ',') fail('a comment between an item and its comma');
    // Only the bracket that closes the whole collection may be in the column of its key.
    const closes = level === 1 && indent === parent && (text[at] === ']' || text[at] === '}');
    if (at < text.length && !closes && (indent <= parent || isMarker(at))) fail('a line inside [ ] or { } that is not indented more than its key');
    return true;
  }

  function flowNode(parent, level) {
    const props = properties(true);
    const broke = props.any && flowSpace(parent, level);
    const c = text[at];
    if (broke && c === ',') fail('an anchor or a tag alone before a comma on the next line');
    if (c === '*') {
      if (props.any) fail('an anchor or a tag on an alias');
      return { value: alias(), json: false };
    }
    if (c === '[' || c === '{') return { value: node(props, c === '[' ? 'seq' : 'map', () => flow(parent, level + 1)), json: true };
    if (c === '"' || c === "'") return { value: node(props, 'quoted', () => quoted(parent)), json: true };
    if (props.any && (c === ',' || c === ']' || c === '}')) return { value: node(props, 'empty', () => null), json: false };
    return { value: node(props, 'plain', () => flowPlain(parent)), json: false };
  }

  /** A flow collection, [...] or {...}. */
  function flow(parent, level) {
    return deeper(() => {
      const isList = text[at] === '[';
      const close = isList ? ']' : '}';
      const out = isList ? [] : new Map();
      const seen = new Set();
      at += 1;
      flowSpace(parent, level);
      while (text[at] !== close) {
        if (text[at] === undefined) fail('a "[" or "{" that is not closed');
        if (text[at] === '?' && (isEnd(text[at + 1]) || isFlowSign(text[at + 1]))) fail('an explicit "?" key');
        const from = at;
        const { value, json } = flowNode(parent, level);
        const oneLine = !text.slice(from, at).includes('\n');
        const broke = flowSpace(parent, level);
        let pair = null;
        if (text[at] === ':' && (json || isEnd(text[at + 1]) || isFlowSign(text[at + 1]))) {
          if (broke || (isList && !oneLine)) fail('a key and its ":" on different lines');
          at += 1;
          flowSpace(parent, level);
          pair = { item: text[at] === ',' || text[at] === close ? null : flowNode(parent, level).value };
          const after = at;
          flowSpace(parent, level);
          // The YAML library rejects a comment in the first column right after some values of a pair.
          if (/\n#/.test(text.slice(after, at))) fail('a comment in the first column after a "key: value" inside { } or [ ]');
        }
        if (!isList) add(out, seen, value, pair?.item ?? null);
        else if (pair === null) out.push(value);
        else {
          const single = new Map();
          add(single, new Set(), value, pair.item);
          out.push(single);
        }
        if (text[at] === ',') {
          at += 1;
          flowSpace(parent, level);
        } else if (text[at] !== close) fail(text[at] === undefined ? 'a "[" or "{" that is not closed' : 'two items with no comma between them');
      }
      at += 1;
      return out;
    });
  }

  /** Adds a pair; `from` is where its key starts. */
  function add(map, seen, key, value, from = at) {
    const refuse = (why) => {
      at = from;
      fail(why);
    };
    if (typeof key === 'object' && key !== null) refuse('a list or a mapping as a key');
    const name = key === null ? '' : String(key);
    if (seen.has(`${typeof key}:${name}`) || map.has(name)) refuse(`the key "${name}" is written twice`);
    seen.add(`${typeof key}:${name}`);
    map.set(name, value);
  }

  /** Whether a "key:" starts here. */
  function keyAhead() {
    const from = at;
    const pattern = /([&!][^ \t\n]*[ \t]+)*/y;
    pattern.lastIndex = at;
    at += pattern.exec(text)[0].length;
    const c = text[at];
    let found = false;
    if (c === '"' || c === "'" || c === '*') {
      const rest = new RegExp(c === '*' ? '\\*[^ \\t\\n,[\\]{}]+' : c === "'" ? "'(?:[^'\\n]|'')*'" : '"(?:[^"\\\\\\n]|\\\\.)*"', 'y');
      rest.lastIndex = at;
      if (rest.test(text)) {
        at = rest.lastIndex;
        skipSpaces();
        found = text[at] === ':' && isEnd(text[at + 1]);
      }
    } else if (plainStarts(false)) {
      segment(false);
      skipSpaces();
      found = text[at] === ':' && isEnd(text[at + 1]);
    }
    at = from;
    return found;
  }

  function mapping(indent) {
    return deeper(() => {
      const map = new Map();
      const seen = new Set();
      for (;;) {
        const from = at;
        const props = properties(false);
        let key;
        if (text[at] === '*') key = props.any ? fail('an anchor or a tag on an alias') : alias();
        else if (text[at] === '"' || text[at] === "'") {
          key = node(props, 'quoted', () => quoted(indent));
          if (text.slice(from, at).includes('\n')) fail('a key over two lines');
        } else key = node(props, 'plain', () => (plainStarts(false) ? segment(false) : fail('a line that is not "key: value"')));
        skipSpaces();
        if (text[at] !== ':' || !isEnd(text[at + 1])) fail('a line that is not "key: value"');
        if (at - from > 1000) fail('a key that is too long');
        at += 1;
        add(map, seen, key, value(indent, 'key'), from);
        const next = nextContent();
        if (next === null || next.marker || next.col < indent) return map;
        if (next.col > indent || next.tabbed) fail('a line that is not indented like the others');
        at = next.at;
      }
    });
  }

  function sequence(indent) {
    return deeper(() => {
      const list = [];
      for (;;) {
        at += 1;
        list.push(value(indent, 'item'));
        const next = nextContent();
        if (next === null || next.marker || next.col < indent) return list;
        if (next.col > indent || next.tabbed) fail('a line that is not indented like the others');
        if (!isItem(next.at)) return list;
        at = next.at;
      }
    });
  }

  /** A scalar or flow node that starts here, in a collection indented `parent` spaces. */
  function inline(parent, props) {
    const c = text[at];
    if (c === '*') {
      if (props.any) fail('an anchor or a tag on an alias');
      const found = alias();
      endLine();
      return found;
    }
    if (c === '|' || c === '>') return node(props, 'block', () => block(parent));
    if (c === '[' || c === '{') {
      return node(props, c === '[' ? 'seq' : 'map', () => {
        const found = flow(parent, 1);
        endLine();
        return found;
      });
    }
    if (c === '"' || c === "'") {
      return node(props, 'quoted', () => {
        const found = quoted(parent);
        endLine();
        return found;
      });
    }
    return node(props, 'plain', () => blockPlain(parent));
  }

  /** The node on the lines below, `at` being the start of the first of them. */
  function below(parent, props, mode) {
    let next = nextContent();
    if (next?.tabbed && (parent < 0 || text[next.at] === '&' || text[next.at] === '!')) fail('a tab in the indentation');
    // An anchor or a tag alone on its line belongs to the node under it.
    while (next !== null && !next.marker && next.col > parent) {
      const start = at;
      at = next.at;
      const more = properties(false);
      if (!more.any || !atLineEnd()) {
        at = start;
        break;
      }
      props = merge(props, more);
      endLine();
      next = nextContent();
    }
    if (parent < 0 && next?.tabbed) fail('a tab in the indentation');
    // A list under a key may start in the column of the key.
    const least = next !== null && mode === 'key' && isItem(next.at) ? parent : parent + 1;
    if (next === null || next.marker || next.col < least) {
      // The YAML library rejects a tab that indents a blank line under an empty value, in most places: refuse them all.
      const blank = text.slice(at, next === null ? text.length : lineStart(next.at)).split('\n');
      if (blank.some((line) => /^ *\t[ \t]*$/.test(line) && line.indexOf('\t') <= Math.max(parent, 0))) fail('a tab in the indentation');
      return node(props, 'empty', () => null);
    }
    at = next.at;
    const list = isItem(at);
    if (list || keyAhead()) {
      if (next.tabbed) fail('a tab in the indentation');
      return node(props, list ? 'seq' : 'map', () => (list ? sequence(column(at)) : mapping(column(at))));
    }
    return inline(parent, merge(props, properties(false)));
  }

  /** The value after a "key:", a "-" or a "---". */
  function value(parent, mode) {
    const indicatorEnd = at;
    skipSpaces();
    const start = at;
    const props = properties(false);
    if (mode === 'item' && props.any && text.slice(indicatorEnd, start).includes('\t')) fail('a tab before an anchor or a tag on the line of a "-"');
    if (atLineEnd()) {
      endLine();
      return below(parent, props, mode);
    }
    if (mode === 'item') {
      const list = isItem(at);
      at = start;
      if (list || keyAhead()) {
        // A collection that starts on the line of its dash: it is indented at its own column.
        if (text.slice(indicatorEnd, start).includes('\t') || (list && props.any)) fail('a tab, an anchor or a tag before a list on the line of a "-"');
        return list ? sequence(column(at)) : mapping(column(at));
      }
      properties(false);
    }
    return inline(parent, props);
  }

  return () => {
    const first = nextContent();
    let document = null;
    if (first !== null && first.col === 0 && text[first.at] === '%') fail('a "%" directive');
    if (first?.marker && text.startsWith('---', first.at)) {
      at = first.at + 3;
      document = value(-1, 'document');
    } else if (!first?.marker) document = below(-1, { anchor: null, tag: null, any: false }, 'document');
    let rest = nextContent();
    if (rest?.marker && text.startsWith('...', rest.at)) {
      at = rest.at + 3;
      endLine();
      rest = nextContent();
    }
    if (rest !== null) {
      at = rest.at;
      fail(rest.marker ? 'a second document' : 'a line that does not continue what is above it');
    }
    return document;
  };
}

/** The document of the text (mappings as Map), or `read: false` with the line and reason it cannot be read. */
export function readYaml(source) {
  const text = source.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  try {
    // The YAML library counts a byte order mark as a column, which matters only to a first line that is not a key.
    if (source.startsWith('\uFEFF') && /^([ \t]|-([ \t\n]|$))/.test(text)) throw new Unreadable('line 1: an indented first line after a byte order mark');
    if (text.includes('\r')) throw new Unreadable('a carriage return that does not end a line');
    // Where the YAML library takes such a line and where it does not is hard to tell: refuse it.
    if (/\n *\t[ \t]*$/.test(text)) throw new Unreadable('a tab on a last line with no line break');
    return { read: true, document: reader(text)() };
  } catch (err) {
    if (err instanceof Unreadable) return { read: false, document: null, problem: err.message };
    throw err;
  }
}
