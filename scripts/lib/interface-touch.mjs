// Does a diff touch interface code? Used by `check`, which has no issue text to decide whether the `interface` lens is worth
// running: the words of an issue are what the interface rules match, and a description such as "the build label shows nothing"
// would match them although the change is not a visual one. This looks at the files and the lines the diff adds instead.
//
// Only added lines of non-test files count, and only the markers of the stack. A stack the table does not know is treated as
// touched, so the lens runs rather than being skipped without a reason.

const TEST_PATH = /(^|\/)(tests?|__tests__|spec|specs)\/|[._](test|spec)\.[a-z]+$|_test\.dart$/i;

const FLUTTER_WIDGET = /\b(Widget|StatelessWidget|StatefulWidget|BuildContext|Scaffold|AppBar|MaterialApp|Text|TextStyle|TextField|Icon|Icons|IconButton|TextButton|ElevatedButton|FilledButton|OutlinedButton|FloatingActionButton|Image|Colors|Color|ColorScheme|Theme|ThemeData|Padding|EdgeInsets|SizedBox|Container|Center|Column|Row|Expanded|Flexible|ListView|GridView|Stack|Positioned|Semantics|MediaQuery|Navigator|Dialog|SnackBar|Tooltip|InputDecoration)\b/;
const WEB_MARKUP = /<\/?(template|div|span|a|button|form|input|label|img|ul|li|section|main|nav|header|footer|h[1-6]|p|table|svg)\b|\b(class|:class|className|v-if|v-for|@click|aria-[a-z]+|role)=/;

const STACKS = {
  flutter: {
    paths: [/\.dart$/i, /(^|\/)res\/(values|drawable|layout)[^/]*\//i, /(^|\/)(web\/index\.html|ios\/.*\.(storyboard|xib))$/i],
    codePaths: /\.dart$/i,
    marker: FLUTTER_WIDGET,
  },
  vue: {
    paths: [/\.(vue|css|scss|sass|less|html|svg)$/i, /(^|\/)tailwind\.config\.[a-z]+$/i],
    codePaths: /\.(js|ts|jsx|tsx)$/i,
    marker: WEB_MARKUP,
  },
  laravel: {
    paths: [/\.blade\.php$/i, /\.(css|scss|sass|less|svg)$/i, /(^|\/)resources\/(views|css|js)\//i],
    codePaths: /\.(php|js|ts)$/i,
    marker: WEB_MARKUP,
  },
};

/** The lines a unified diff adds, by file: [{ path, added: [line, ...] }]. */
export function addedByFile(diffText) {
  const files = [];
  let current = null;
  for (const line of String(diffText ?? '').split('\n')) {
    const head = line.match(/^\+\+\+ (?:b\/)?(.+)$/);
    if (head) { current = { path: head[1].trim(), added: [] }; files.push(current); continue; }
    if (line.startsWith('--- ')) continue;
    if (current && line.startsWith('+')) current.added.push(line.slice(1));
  }
  return files.filter((f) => f.path !== '/dev/null');
}

/**
 * stack   the stack of the platform ('flutter', 'vue', 'laravel', ...)
 * files   [{ path, added: [lines] }] as addedByFile returns them
 * Returns { touched, reason }.
 */
export function touchesInterface({ stack, files }) {
  const table = STACKS[stack];
  const real = (files ?? []).filter((f) => !TEST_PATH.test(f.path));
  if (!table) return { touched: true, reason: `the interface files of the stack ${stack} are not known, so the lens runs` };
  for (const f of real) {
    if (table.paths.some((re) => re.test(f.path)) && (!table.codePaths.test(f.path) || f.added.some((l) => table.marker.test(l)))) {
      return { touched: true, reason: `${f.path} changes interface code` };
    }
    if (table.codePaths.test(f.path) && f.added.some((l) => table.marker.test(l))) {
      return { touched: true, reason: `${f.path} adds a line about the interface` };
    }
  }
  return { touched: false, reason: 'the diff adds no interface code outside the tests' };
}
