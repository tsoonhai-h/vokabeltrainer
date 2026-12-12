// Notenzeilen als SVG (Violinschlüssel aus der Schrift FreeSerif, GPL mit Font-Ausnahme).
const CLEF = 'M434 2Q464 -103 464 -170Q464 -223 427.0 -257.0Q390 -291 337 -291Q287 -291 250.0 -261.5Q213 -232 213 -190Q213 -160 233.5 -133.5Q254 -107 283.5 -107.0Q313 -107 331.5 -128.5Q350 -150 350 -178Q350 -240 280 -240Q298 -268 338 -268Q353 -268 368.5 -263.5Q384 -259 401.0 -248.0Q418 -237 428.5 -213.5Q439 -190 439 -157Q439 -136 411 -6Q389 -12 356 -12Q259 -12 189.5 60.0Q120 132 120 232Q120 267 131.5 303.0Q143 339 157.5 366.5Q172 394 200.5 428.5Q229 463 248.5 483.5Q268 504 303 539Q280 621 280 689Q280 779 313.0 839.5Q346 900 379 900Q389 900 401.5 887.0Q414 874 426.0 851.0Q438 828 446.5 790.5Q455 753 455 710Q455 551 342 447L368 329Q384 332 397 332Q458 332 500.0 282.5Q542 233 542 162Q542 44 434 2ZM426 746Q426 801 394 801Q358 801 333.0 748.0Q308 695 308 630Q308 588 321 557Q359 580 392.5 639.5Q426 699 426 746ZM498 128Q498 183 466.0 216.0Q434 249 383 249L428 23Q498 52 498 128ZM407 17 361 247Q334 241 311.5 214.0Q289 187 289 158Q289 143 295.0 128.5Q301 114 309.5 104.0Q318 94 327.0 86.0Q336 78 342.0 74.5Q348 71 348 71L340 66Q307 75 277.5 106.0Q248 137 248 184Q248 231 277.5 270.5Q307 310 343 323L325 430Q168 299 168 177Q168 104 223.0 55.0Q278 6 348 6Q365 6 407 17Z';

/** Tonnamen mit Oktavlage, von c′ aufwärts. Index = Abstand in Stufen von c′. */
export const NOTE_NAMES = ['c′', 'd′', 'e′', 'f′', 'g′', 'a′', 'h′', 'c″', 'd″', 'e″', 'f″', 'g″'];

/** "g'", "g′", "c''" oder "c″" → Index (c′ = 0); unbekannt → -1. */
export function noteIndex(name) {
  const n = String(name || '').trim().replace(/''|"/g, '″').replace(/'/g, '′');
  return NOTE_NAMES.indexOf(n);
}

const LINE = 14; // Abstand der Notenlinien
const TOP = 34; // oberste Linie (f″)
const BOTTOM = TOP + 4 * LINE; // unterste Linie (e′)
export function noteY(i) {
  return BOTTOM - (i - 2) * (LINE / 2);
}

function noteShape(x, i, value, color) {
  const y = noteY(i);
  const hollow = value === 'w' || value === 'h';
  const up = i < 6; // bis a′ Hals nach oben, ab h′ nach unten
  let s = '';
  // Hilfslinien (c′ unten, ab a″ oben)
  if (i <= 0) s += `<line x1="${x - 13}" y1="${noteY(0)}" x2="${x + 13}" y2="${noteY(0)}" stroke="#172033" stroke-width="1.6"/>`;
  if (i >= 12) s += `<line x1="${x - 13}" y1="${noteY(12)}" x2="${x + 13}" y2="${noteY(12)}" stroke="#172033" stroke-width="1.6"/>`;
  const rx = value === 'w' ? 8.6 : 7.4;
  s += `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="5.4" transform="rotate(-20 ${x} ${y})" fill="${hollow ? 'none' : color}" stroke="${color}" stroke-width="${hollow ? 2.6 : 1}"/>`;
  if (value !== 'w') {
    const sx = up ? x + 6.6 : x - 6.6;
    const sy = up ? y - 40 : y + 40;
    s += `<line x1="${sx}" y1="${y + (up ? -1 : 1)}" x2="${sx}" y2="${sy}" stroke="${color}" stroke-width="1.8"/>`;
    if (value === 'e') {
      s += up
        ? `<path d="M${sx} ${sy} c 2 9 14 12 10 28 c 2 -12 -6 -16 -10 -18 z" fill="${color}"/>`
        : `<path d="M${sx} ${sy} c 2 -9 14 -12 10 -28 c 2 12 -6 16 -10 18 z" fill="${color}"/>`;
    }
  }
  return s;
}

/**
 * Notenzeile zeichnen.
 * notes: [{ i, value: 'w'|'h'|'q'|'e', color }]; slots: Anzahl der Plätze (Breite);
 * pick: { from, to } → unsichtbare Tippflächen mit data-note für jede Stufe.
 */
export function staffSvg({ notes = [], slots = 0, pick = null, clef = true, center = false } = {}) {
  const start = clef ? 62 : 16;
  const step = 46;
  const n = Math.max(slots, notes.length, 1);
  const width = start + n * step + 6;
  const height = 132;
  let s = `<svg viewBox="0 0 ${width} ${height}" width="100%" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Notenzeile">`;
  for (let k = 0; k < 5; k += 1) s += `<line x1="4" y1="${TOP + k * LINE}" x2="${width - 4}" y2="${TOP + k * LINE}" stroke="#172033" stroke-width="1.4"/>`;
  if (clef) s += `<path d="${CLEF}" transform="translate(-4 91) scale(0.09 -0.09)" fill="#172033"/>`;
  if (pick) {
    for (let i = pick.from; i <= pick.to; i += 1) {
      s += `<rect data-note="${i}" x="${start - 10}" y="${noteY(i) - LINE / 4}" width="${width - start}" height="${LINE / 2}" fill="transparent" style="cursor:pointer"/>`;
    }
  }
  const shift = center ? ((n - notes.length) * step) / 2 : 0;
  notes.forEach((nt, k) => {
    const x = start + shift + k * step + step / 2;
    s += noteShape(nt.x ?? x, nt.i, nt.value || 'q', nt.color || '#172033');
  });
  return s + '</svg>';
}

/**
 * Beschriftungslinie über einer Zeichnung: Punkt am Teil, Linie nach außen, Strich mit „?“ oder dem Namen.
 * pt = [x, y, lx, ly] in Einheiten der Zeichnung (view = viewBox). Die Linie endet am Ende des Strichs,
 * damit sie die Schrift nicht kreuzt.
 */
export function labelSvg(view, pt, text, state) {
  const [x, y, lx, ly] = pt;
  const [vx, , vw] = view.split(/\s+/).map(Number);
  const color = state === 'right' ? '#2459D6' : '#C2560C';
  const word = text || '?';
  const side = lx <= x - 40 ? 'left' : lx >= x + 40 ? 'right' : 'vertical';
  let x1;
  let x2;
  if (side === 'left') { x1 = vx + 4; x2 = lx; }
  else if (side === 'right') { x1 = lx; x2 = vx + vw - 4; }
  else {
    const len = Math.max(110, word.length * 19);
    // Strich zur Bildmitte hin ausrichten, damit er nicht aus dem Bild ragt
    if (lx > vx + vw / 2) { x1 = lx - len; x2 = lx; } else { x1 = lx; x2 = lx + len; }
    x1 = Math.max(vx + 4, x1); x2 = Math.min(vx + vw - 4, x2);
  }
  const len = x2 - x1;
  const fs = Math.min(text ? 30 : 40, (len - 6) / (word.length * 0.56));
  const tx = side === 'left' ? x2 - 4 : side === 'right' ? x1 + 4 : (x1 + x2) / 2;
  const anchor = side === 'left' ? 'end' : side === 'right' ? 'start' : 'middle';
  return `<svg viewBox="${view}" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
<path d="M${x} ${y} L${lx} ${ly}" stroke="#fff" stroke-width="7" stroke-linecap="round"/>
<path d="M${x} ${y} L${lx} ${ly}" stroke="${color}" stroke-width="3.5" stroke-linecap="round"/>
<line x1="${x1}" y1="${ly}" x2="${x2}" y2="${ly}" stroke="${color}" stroke-width="4" stroke-linecap="round"/>
<circle cx="${x}" cy="${y}" r="9" fill="${color}" stroke="#fff" stroke-width="3.5"/>
<text x="${tx}" y="${ly - 8}" font-size="${fs.toFixed(1)}" font-weight="900" text-anchor="${anchor}" fill="${color}" font-family="Nunito, sans-serif">${word}</text>
</svg>`;
}
