// The mark in the corner of the demo GIF: the motion of the animated logo, placed on the timeline of the demo.
// Writes one SVG per distinct frame and the list of frames to the folder it is given. record.sh runs it.
const fs = require('fs');
const path = require('path');
const out = process.argv[2];
// The drawing formulas are those of the logo; short.cjs writes its own files when run, so only they are read.
const src = fs.readFileSync(path.join(__dirname, '..', 'source', 'short.cjs'), 'utf8');
const from = src.indexOf('const RAD'), to = src.indexOf('// ---- muestreo');
if (from < 0 || to < from) throw new Error('short.cjs no longer has the markers around its formulas');
const state = new Function(src.slice(from, to) + '\nreturn state;')();

const f = (x) => Number(x.toFixed(2));
function svg(t) {
  const s = state(t);
  // The last speck of black left by think would show in the issue mark.
  if (t >= 2200 && t < 2600) s.fillR = 0;
  const lines = (color) => `<g stroke="${color}" stroke-width="8" stroke-linecap="round" opacity="${s.chev && s.cop}">` +
    [-1, 1].map((k) => `<line x1="${f(s.chev.tx)}" y1="0" x2="${f(s.chev.ux)}" y2="${f(k * s.chev.uy)}"/>`).join('') + '</g>';
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-88 -88 176 176" width="440" height="440">' +
    '<defs><radialGradient id="g"><stop offset=".86" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>' +
    '<clipPath id="c"><circle r="54.5"/></clipPath><mask id="m" maskUnits="userSpaceOnUse" x="-100" y="-100" width="200" height="200"><g clip-path="url(#c)">' +
    `<circle r="${f(s.fillR)}" fill="#fff"/><circle cx="-60" r="${f(s.wipeR)}" fill="url(#g)"/><circle cx="${f(s.slideX)}" r="${f(s.slideR)}" fill="#fff"/></g></mask></defs>` +
    '<rect x="-88" y="-88" width="176" height="176" fill="#fff"/>' +
    `<circle r="${f(s.dotR)}" fill="#000"/>` +
    `<circle r="${f(s.ringR)}" pathLength="100" transform="rotate(-99.2)" fill="none" stroke="#000" stroke-width="8" stroke-linecap="round" stroke-dasharray="${s.dash}" opacity="${s.ringR ? 1 : 0}"/>` +
    '<g mask="url(#m)"><circle r="54" fill="#000"/></g>' +
    '<g stroke="#000" stroke-width="8" stroke-linecap="round">' +
    s.rays.map((r) => `<line x1="${f(r.x1)}" y1="${f(r.y1)}" x2="${f(r.x2)}" y2="${f(r.y2)}" opacity="${f(r.op)}"/>`).join('') + '</g>' +
    lines('#000') + '<g mask="url(#m)">' + lines('#fff') + '</g></svg>';
}

// The seconds are those of the recording: change them when the pauses of flow-demo.sh change.
// Each step: when it starts in the GIF (seconds) and the stretches of the logo timeline (ms) it plays, at half speed.
const STEPS = [
  [0.0, [[900, 900]]],          // feature: the plain ring
  [1.0, [[900, 1800]]],         // think
  [11.2, [[1800, 2249]]],       // issue: the rays leave and only the entry line stays
  [17.27, [[2250, 2950]]],      // go
  [27.79, [[2950, 3600]]],      // review
  [37.8, [[3600, 4600]]],       // ship
];
const FPS = 25, SPEED = 0.5, TOTAL = 42 * FPS;
const at = (seconds) => {
  const [start, parts] = STEPS.filter(([s]) => s <= seconds).pop();
  let ms = (seconds - start) * 1000 * SPEED;
  for (const [a, b] of parts) {
    const len = Math.abs(b - a);
    if (ms <= len) return a + Math.sign(b - a) * ms;
    ms -= len;
  }
  return parts[parts.length - 1][1];
};
const unique = new Map();
const frames = [];
for (let k = 0; k < TOTAL; k++) {
  const code = svg(at(k / FPS));
  if (!unique.has(code)) unique.set(code, unique.size);
  frames.push(unique.get(code));
}
for (const [code, i] of unique) fs.writeFileSync(`${out}/u${String(i).padStart(4, '0')}.svg`, code);
fs.writeFileSync(`${out}/frames.txt`, frames.join('\n'));
console.log('distinct frames:', unique.size);
