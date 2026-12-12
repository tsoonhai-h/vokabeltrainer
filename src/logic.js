// Reine Lernlogik ohne DOM und ohne Alpine – damit sie sich mit `npm test` prüfen lässt.
import { noteIndex } from './staff.js';

export const PART_SIZE = 8;

/** Lektionsdatei (deutsche Schlüssel) in das interne Format bringen. */
export function normalizeLesson(id, raw) {
  const words = (raw.woerter || []).map((w, i) => ({
    id: `${id}-${i}`,
    en: String(w.en || '').trim(),
    de: String(w.de || '').trim(),
    img: w.bild || '',
    imgFile: w.bildDatei || '',
    move: w.bewegung || '',
    esel: w.eselsbruecke || '',
    spell: w.schreibweise || '',
    example: w.beispiel || '',
    gap: w.luecke && w.beispiel && w.beispiel.includes(w.luecke) ? w.luecke : '',
  })).filter((w) => w.en && w.de);
  return {
    id,
    name: raw.name || id,
    emoji: raw.emoji || '📘',
    lang: raw.sprache || '',
    testTitle: raw.probearbeitTitel || 'Fit für die Klassenarbeit',
    reward: typeof raw.belohnung === 'string' ? { bild: '🏆', text: raw.belohnung } : (raw.belohnung || null),
    words,
    exercises: normalizeExercises(raw.uebungen),
    testExercises: normalizeExercises(raw.probearbeit),
  };
}

/**
 * lektionen.json lesen: Fächer mit ihren Lektionen.
 * Das alte Format ({ lektionen: [...] }) wird als Fach „Englisch“ gelesen.
 */
export function normalizeIndex(index) {
  const raw = index && Array.isArray(index.faecher)
    ? index.faecher
    : [{ id: 'englisch', name: 'Englisch', emoji: '🇬🇧', sprache: 'en-GB', lektionen: (index && index.lektionen) || [] }];
  return raw.filter((f) => f && f.id).map((f) => ({
    id: f.id,
    name: f.name || f.id,
    emoji: f.emoji || '📚',
    lang: f.sprache || 'en-GB',
    entries: (Array.isArray(f.lektionen) ? f.lektionen : []).filter((e) => e && e.id && e.datei),
  }));
}

/** Übungen aus der Lektionsdatei (Regeln, Auswahl, freie Aufgaben). */
export function normalizeExercises(list) {
  if (!Array.isArray(list)) return [];
  const pair = (s) => ({ en: String(s.en || ''), de: String(s.de || '') });
  return list.filter((u) => u && u.id && ['regel', 'auswahl', 'freitext', 'wortkasten', 'zuordnen', 'schreiben', 'noten-setzen'].includes(u.typ)).map((u) => withCommon(normalizeOne(u, pair), u))
    .filter((u) => u.type === 'regel' ? u.rules.some((x) => x.examples.length) : u.items.length > 0);
}

/** Übungsarten, bei denen richtig/falsch gezählt wird. */
export const SCORED_TYPES = ['auswahl', 'wortkasten', 'zuordnen', 'schreiben', 'noten-setzen'];

/** Felder, die alle Übungsarten haben können (Abschnitt, Zeichnung, feste Reihenfolge). */
function withCommon(ex, u) {
  const z = u.zeichnung && u.zeichnung.datei ? u.zeichnung : null;
  return {
    ...ex,
    section: u.abschnitt || '',
    fixed: !!u.fest,
    drawing: z ? { file: z.datei, view: z.ansicht || '0 0 100 100', points: z.punkte || {} } : null,
  };
}

/** Zusatzfelder einer Frage: Noten, Notenwert, Punkt auf der Zeichnung, andere richtige Schreibweisen. */
function itemExtras(a) {
  const notes = String(a.noten || '').split(/\s+/).filter(Boolean).map(noteIndex);
  return {
    notes: notes.every((i) => i >= 0) ? notes : [],
    value: ['w', 'h', 'q', 'e'].includes(a.wert) ? a.wert : 'q',
    point: a.punkt || '',
    alts: Array.isArray(a.alternativen) ? a.alternativen : [],
    anyOrder: !!a.beliebig, // Lücken dürfen in beliebiger Reihenfolge gefüllt werden
  };
}

/** Geschriebene Antwort prüfen: Groß/klein, Leerzeichen und Satzzeichen am Ende egal. */
export function typedMatches(typed, answer, alts = []) {
  const n = (x) => String(x || '').toLowerCase().replace(/[’`]/g, "'").replace(/\s+/g, ' ').replace(/[.!?,;:]+$/, '').trim();
  return n(typed) !== '' && [answer, ...alts].some((x) => n(typed) === n(x));
}

function normalizeOne(u, pair) {
  if (u.typ === 'zuordnen') {
    const left = Array.isArray(u.links) ? u.links : [];
    const right = Array.isArray(u.rechts) ? u.rechts : [];
    return {
      id: u.id, title: u.titel || u.id, type: 'zuordnen', hint: u.hinweis || '', note: u.merke || '', example: u.beispiel && u.beispiel.en ? { en: String(u.beispiel.en), de: String(u.beispiel.de || '') } : null,
      rules: [], left, right,
      items: (u.paare || []).filter((x) => left.includes(x.links) && right.includes(x.rechts))
        .map((x) => ({ prompt: x.links, answer: x.rechts, word: '', image: '', points: [], options: [], sentences: (x.saetze || []).map(pair) })),
    };
  }
  if (u.typ === 'wortkasten') {
    const bank = Array.isArray(u.woerter) ? u.woerter : [];
    return {
      id: u.id, title: u.titel || u.id, type: 'wortkasten', hint: u.hinweis || '', note: u.merke || '', example: u.beispiel && u.beispiel.en ? { en: String(u.beispiel.en), de: String(u.beispiel.de || '') } : null,
      rules: [], bank,
      items: (u.aufgaben || []).map((a) => {
        const gaps = Array.isArray(a.luecken) ? a.luecken : [];
        return { prompt: a.frage || '', gaps, answer: gaps.join(' … '), word: a.wort || '', image: a.bild || '', points: [], options: [], sentences: (a.saetze || []).map(pair), ...itemExtras(a) };
      }).filter((a) => a.gaps.length && a.gaps.every((g) => bank.includes(g)) && a.prompt.split('____').length - 1 === a.gaps.length),
    };
  }
  return {
    id: u.id,
    title: u.titel || u.id,
    type: u.typ,
    hint: u.hinweis || '',
    note: u.merke || '', example: u.beispiel && u.beispiel.en ? { en: String(u.beispiel.en), de: String(u.beispiel.de || '') } : null,
    rules: (u.regeln || []).map((x) => ({
      left: x.links || '',
      examples: Array.isArray(x.beispiele) ? x.beispiele.map(pair) : (x.rechts ? [{ en: x.rechts, de: x.de || '' }] : []),
    })),
    items: (u.aufgaben || []).map((a) => ({
      prompt: a.frage || '',
      image: a.bild || '',
      word: a.wort || '',
      points: Array.isArray(a.punkte) ? a.punkte : [],
      options: Array.isArray(a.optionen) ? a.optionen : [],
      answer: a.richtig || '',
      sentences: (a.saetze || []).map(pair),
      ...itemExtras(a),
    })).filter((a) => (u.typ !== 'auswahl' || (a.options.includes(a.answer) && a.options.length >= 2))
      && (u.typ !== 'schreiben' || a.answer)
      && (u.typ !== 'noten-setzen' || noteIndex(a.answer) >= 0)),
  };
}

/** Text für die Sprachausgabe aufbereiten (Pfeile und Striche als Pause). */
export function speakableText(text) {
  return String(text).replace(/\b([a-h])″/g, 'zweigestrichenes $1').replace(/\b([a-h])′/g, 'eingestrichenes $1').replace(/[→↔|]/g, ', ').replace(/ – /g, ', ').replace(/_{2,}/g, ' ').replace(/\s+/g, ' ').trim();
}

/** Wörter in Teile zu je PART_SIZE aufteilen. */
export function splitParts(words, size = PART_SIZE) {
  const parts = [];
  for (let i = 0; i < words.length; i += size) parts.push(words.slice(i, i + size));
  return parts;
}

/** „1–8“ für Teil 0 usw. */
export function partRange(partIndex, total, size = PART_SIZE) {
  const from = partIndex * size + 1;
  const to = Math.min(total, (partIndex + 1) * size);
  return `${from}–${to}`;
}

/** Text für die Sprachausgabe: nur die Grundform, ohne Klammern und Vergangenheitsform. */
export function speakText(en) {
  return String(en).split(',')[0].replace(/\(.*?\)/g, '').replace(/\s+/g, ' ').trim();
}

/** Kleiner deterministischer Zufallsgenerator (für reproduzierbare Tests). */
export function seededRandom(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle(list, rand = Math.random) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Vier Antwortmöglichkeiten (deutsche Bedeutungen) für ein Quizwort.
 * Falsche Antworten kommen bevorzugt aus der aktuellen Übungsrunde, sonst aus der ganzen Lektion.
 */
export function quizOptions(word, sessionWords, allWords, rand = Math.random, field = 'de') {
  const seen = new Set([word[field].toLowerCase()]);
  const pick = (pool) => shuffle(pool, rand).filter((w) => {
    const key = (w[field] || '').toLowerCase();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  let wrong = pick(sessionWords.filter((w) => w.id !== word.id));
  if (wrong.length < 3) wrong = wrong.concat(pick(allWords.filter((w) => w.id !== word.id)));
  return shuffle([word[field], ...wrong.slice(0, 3).map((w) => w[field])], rand);
}

/** Antwortmöglichkeiten für den Lückensatz: Wortformen aus anderen Beispielsätzen. */
export function gapOptions(word, sessionWords, allWords, rand = Math.random) {
  const withGap = (list) => list.filter((w) => w.gap);
  const opts = quizOptions(word, withGap(sessionWords), withGap(allWords), rand, 'gap');
  // Groß-/Kleinschreibung angleichen, damit ein großer Anfangsbuchstabe die Lösung nicht verrät
  const upper = word.gap[0] === word.gap[0].toUpperCase() && word.gap[0] !== word.gap[0].toLowerCase();
  return opts.map((o) => (o === word.gap ? o : (upper ? o[0].toUpperCase() : o[0].toLowerCase()) + o.slice(1)));
}

/** Beispielsatz in drei Stücke teilen, damit das Lernwort hervorgehoben werden kann. */
export function splitExample(example, gap) {
  const i = gap ? example.indexOf(gap) : -1;
  if (i < 0) return { pre: example, word: '', post: '' };
  return { pre: example.slice(0, i), word: gap, post: example.slice(i + gap.length) };
}

/** Leerer Lernstand für eine Lektion. */
export function emptyProgress() {
  return { pins: [], quizRight: [], partMedals: [], medal: false, selected: [0], exercisesDone: [], exerciseScores: {} };
}

/** Fehlende Felder ergänzen (z. B. nach einem Update der App). */
export function repairProgress(p) {
  const base = emptyProgress();
  if (!p || typeof p !== 'object') return base;
  return {
    pins: Array.isArray(p.pins) ? p.pins : base.pins,
    quizRight: Array.isArray(p.quizRight) ? p.quizRight : base.quizRight,
    partMedals: Array.isArray(p.partMedals) ? p.partMedals : base.partMedals,
    medal: !!p.medal,
    selected: Array.isArray(p.selected) && p.selected.length ? p.selected : base.selected,
    exercisesDone: Array.isArray(p.exercisesDone) ? p.exercisesDone : base.exercisesDone,
    exerciseScores: p.exerciseScores && typeof p.exerciseScores === 'object' ? p.exerciseScores : base.exerciseScores,
  };
}

/**
 * Ergebnis einer Auswahl-Übung speichern.
 * answers: [{ idx, right }] – idx ist die Nummer der Frage in der ganzen Übung.
 * Bei `retry` (nur die falschen nochmal) bleiben die vorher richtigen Fragen richtig.
 */
export function recordExerciseResult(progress, id, total, answers, retry = false) {
  const prev = progress.exerciseScores[id];
  const nowWrong = answers.filter((a) => !a.right).map((a) => a.idx);
  let wrong = nowWrong;
  if (retry && prev) {
    const asked = new Set(answers.map((a) => a.idx));
    wrong = [...prev.wrong.filter((i) => !asked.has(i)), ...nowWrong];
  }
  wrong = [...new Set(wrong)].sort((a, b) => a - b);
  const done = progress.exercisesDone.includes(id) ? progress.exercisesDone : [...progress.exercisesDone, id];
  return { ...progress, exercisesDone: done, exerciseScores: { ...progress.exerciseScores, [id]: { total, wrong } } };
}

export function isPinned(progress, word) {
  return progress.pins.includes(word.en);
}

/** Stern setzen oder entfernen. Gibt einen neuen Lernstand zurück. */
export function togglePin(progress, word) {
  const pins = isPinned(progress, word)
    ? progress.pins.filter((en) => en !== word.en)
    : [...progress.pins, word.en];
  return { ...progress, pins };
}

/** Richtige Quizantwort merken (nur das Quiz zählt für Orden). */
export function recordQuizAnswer(progress, word, correct) {
  if (!correct || progress.quizRight.includes(word.en)) return progress;
  return { ...progress, quizRight: [...progress.quizRight, word.en] };
}

/**
 * Nach einer Quizrunde: neue kleine Orden und ggf. den großen Orden vergeben.
 * Gibt { progress, newParts, newMedal } zurück.
 */
export function awardMedals(progress, words) {
  const parts = splitParts(words);
  const right = new Set(progress.quizRight);
  const newParts = [];
  const partMedals = progress.partMedals.slice();
  parts.forEach((part, i) => {
    if (!partMedals.includes(i) && part.every((w) => right.has(w.en))) {
      partMedals.push(i);
      newParts.push(i);
    }
  });
  const mastered = words.length > 0 && words.every((w) => right.has(w.en));
  const newMedal = mastered && !progress.medal;
  return {
    progress: { ...progress, partMedals, medal: progress.medal || mastered },
    newParts,
    newMedal,
  };
}

export function pickReward(list, rand = Math.random) {
  if (!list || list.length === 0) return { bild: '🏆', text: 'Zeig Mama deinen Orden!' };
  return list[Math.floor(rand() * list.length)];
}

/** Teil an- oder abwählen. Mindestens ein Teil bleibt immer gewählt. */
export function toggleSelected(selected, i) {
  if (selected.includes(i)) {
    return selected.length > 1 ? selected.filter((x) => x !== i) : selected;
  }
  return [...selected, i].sort((a, b) => a - b);
}

/** Gewählte Teile als Wortbereich, z. B. „1–16“ oder „1–8, 17–24“. */
export function selectionRange(selected, total, size = PART_SIZE) {
  const sorted = [...selected].sort((a, b) => a - b);
  const groups = [];
  for (const i of sorted) {
    const last = groups[groups.length - 1];
    if (last && last[1] === i - 1) last[1] = i;
    else groups.push([i, i]);
  }
  return groups.map(([a, b]) => `${a * size + 1}–${Math.min(total, (b + 1) * size)}`).join(', ');
}
