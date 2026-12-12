import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  normalizeLesson, splitParts, partRange, speakText, quizOptions, seededRandom,
  emptyProgress, togglePin, isPinned, recordQuizAnswer, awardMedals, repairProgress, pickReward,
  toggleSelected, selectionRange, gapOptions, splitExample, speakableText,
} from '../src/logic.js';

const raw = JSON.parse(readFileSync(new URL('../public/lektion-1.json', import.meta.url)));
const lesson = normalizeLesson('lektion-1', raw);

test('Lektion 1 hat 32 Wörter in 4 Teilen', () => {
  assert.equal(lesson.words.length, 32);
  assert.equal(splitParts(lesson.words).length, 4);
  assert.equal(partRange(0, 32), '1–8');
  assert.equal(partRange(3, 32), '25–32');
  assert.equal(partRange(2, 20), '17–20');
});

test('Sprachausgabe nutzt nur die Grundform', () => {
  assert.equal(speakText('to speak, spoke'), 'to speak');
  assert.equal(speakText('to point (at)'), 'to point');
});

test('Quiz: 4 verschiedene Antworten, die richtige ist dabei', () => {
  const rand = seededRandom(1);
  for (const w of lesson.words) {
    const opts = quizOptions(w, lesson.words.slice(0, 8), lesson.words, rand);
    assert.equal(opts.length, 4);
    assert.equal(new Set(opts).size, 4);
    assert.ok(opts.includes(w.de));
  }
  // auch bei kleinen Runden (z. B. 2 Wörter auf „Nochmal üben“)
  const opts = quizOptions(lesson.words[0], lesson.words.slice(0, 2), lesson.words, rand);
  assert.equal(opts.length, 4);
});

test('Stern setzen und entfernen', () => {
  let p = emptyProgress();
  p = togglePin(p, lesson.words[0]);
  assert.ok(isPinned(p, lesson.words[0]));
  p = togglePin(p, lesson.words[0]);
  assert.ok(!isPinned(p, lesson.words[0]));
});

test('Kleine Orden pro Teil, großer Orden erst bei allen Wörtern', () => {
  let p = emptyProgress();
  for (const w of lesson.words.slice(0, 8)) p = recordQuizAnswer(p, w, true);
  let r = awardMedals(p, lesson.words);
  assert.deepEqual(r.newParts, [0]);
  assert.equal(r.newMedal, false);
  p = r.progress;
  // derselbe Teil gibt keinen zweiten Orden
  r = awardMedals(p, lesson.words);
  assert.deepEqual(r.newParts, []);
  // falsche Antworten zählen nicht
  p = recordQuizAnswer(p, lesson.words[8], false);
  assert.ok(!p.quizRight.includes(lesson.words[8].en));
  for (const w of lesson.words) p = recordQuizAnswer(p, w, true);
  r = awardMedals(p, lesson.words);
  assert.deepEqual(r.newParts, [1, 2, 3]);
  assert.equal(r.newMedal, true);
  assert.equal(awardMedals(r.progress, lesson.words).newMedal, false);
});

test('Kaputter Speicherstand wird repariert', () => {
  assert.deepEqual(repairProgress(null), emptyProgress());
  assert.deepEqual(repairProgress({ pins: ['x'] }).pins, ['x']);
});

test('Belohnungsliste', () => {
  const list = JSON.parse(readFileSync(new URL('../public/belohnungen.json', import.meta.url))).belohnungen;
  assert.equal(list.length, 15);
  assert.ok(pickReward(list, seededRandom(3)).text.length > 0);
  assert.equal(pickReward([]).bild, '🏆');
});

test('Mehrere Teile wählen', () => {
  let s = [0];
  s = toggleSelected(s, 2);
  assert.deepEqual(s, [0, 2]);
  s = toggleSelected(s, 1);
  assert.deepEqual(s, [0, 1, 2]);
  assert.equal(selectionRange(s, 32), '1–24');
  assert.equal(selectionRange([0, 2], 32), '1–8, 17–24');
  assert.equal(selectionRange([3], 30), '25–30');
  assert.deepEqual(toggleSelected([1], 1), [1]); // letzter Teil bleibt gewählt
  assert.deepEqual(repairProgress({}).selected, [0]);
});

test('Lückensatz: Beispiele, Lücken und Antwortmöglichkeiten', () => {
  for (const file of ['lektion-1', 'seite-248']) {
    const l = normalizeLesson(file, JSON.parse(readFileSync(new URL(`../public/${file}.json`, import.meta.url))));
    const gaps = l.words.filter((w) => w.gap);
    assert.ok(gaps.length >= 19, file);
    const rand = seededRandom(7);
    for (const w of gaps) {
      assert.ok(w.example.includes(w.gap));
      const opts = gapOptions(w, gaps.slice(0, 3), l.words, rand);
      assert.equal(opts.length, 4);
      assert.equal(new Set(opts.map((o) => o.toLowerCase())).size, 4);
      assert.ok(opts.includes(w.gap));
      const caps = opts.map((o) => o[0] === o[0].toUpperCase());
      assert.ok(caps.every((c) => c === caps[0]), `${w.en}: ${opts}`);
    }
  }
  assert.deepEqual(splitExample('I said yes and nodded my head.', 'nodded'), { pre: 'I said yes and ', word: 'nodded', post: ' my head.' });
  assert.deepEqual(splitExample('fast ↔ slow', ''), { pre: 'fast ↔ slow', word: '', post: '' });
});

test('Übungen in Lektion 3', () => {
  const l = normalizeLesson('lektion-3', JSON.parse(readFileSync(new URL('../public/lektion-3.json', import.meta.url))));
  assert.equal(l.exercises.length, 9);
  for (const u of l.exercises) {
    if (u.type === 'regel') assert.ok(u.rules.every((r) => r.left && r.examples.length && r.examples.every((e) => e.en && e.de)));
    for (const a of u.items) {
      assert.ok(a.sentences.length > 0, `${u.id}: Sätze fehlen`);
      assert.ok(a.sentences.every((s) => s.en && s.de), `${u.id}: Übersetzung fehlt`);
      if (u.type === 'auswahl') assert.equal(new Set(a.options).size, 4);
    }
  }
  assert.equal(speakableText('small → smaller, dark → darker'), 'small , smaller, dark , darker');
  assert.deepEqual(normalizeLesson('x', { woerter: [] }).exercises, []);
});

test('Fit für die Klassenarbeit: eigener Bereich in Lektion 3', () => {
  const l = normalizeLesson('lektion-3', JSON.parse(readFileSync(new URL('../public/lektion-3.json', import.meta.url))));
  const raw = JSON.parse(readFileSync(new URL('../public/lektion-3.json', import.meta.url))).probearbeit;
  assert.equal(l.testExercises.length, raw.length, 'keine Aufgabe verloren');
  const ids = new Set(l.exercises.map((u) => u.id));
  for (const u of l.testExercises) {
    assert.ok(!ids.has(u.id), 'nicht mit Übungen vermischt');
    const r = raw.find((x) => x.id === u.id);
    assert.equal(u.items.length, (r.aufgaben || r.paare).length, `${u.id}: keine Frage verloren`);
    for (const it of u.items) {
      if (u.type === 'auswahl') assert.ok(it.options.includes(it.answer) && new Set(it.options).size === it.options.length);
      if (u.type === 'wortkasten') assert.ok(it.gaps.every((g) => u.bank.includes(g)));
      if (u.type === 'zuordnen') assert.ok(u.left.includes(it.prompt) && u.right.includes(it.answer));
      assert.ok(it.sentences.length && it.sentences.every((s) => s.en && s.de), 'Übersetzung fehlt');
    }
    if (u.type === 'wortkasten') {
      const used = u.items.flatMap((it) => it.gaps);
      assert.equal(new Set(used).size, used.length, `${u.id}: jedes Wort nur einmal`);
    }
  }
  assert.deepEqual(l.testExercises.map((u) => u.type).filter((t) => t !== 'auswahl').sort(), ['schreiben', 'wortkasten', 'wortkasten', 'wortkasten', 'zuordnen', 'zuordnen']);
  assert.deepEqual(normalizeLesson('x', { woerter: [] }).testExercises, []);
});

test('Ergebnis einer Übung: richtig/falsch merken, falsche nachholen', async () => {
  const { recordExerciseResult } = await import('../src/logic.js');
  let p = emptyProgress();
  p = recordExerciseResult(p, 'pa-1', 5, [0, 1, 2, 3, 4].map((idx) => ({ idx, right: idx % 2 === 0 })));
  assert.deepEqual(p.exerciseScores['pa-1'], { total: 5, wrong: [1, 3] });
  assert.ok(p.exercisesDone.includes('pa-1'));
  p = recordExerciseResult(p, 'pa-1', 5, [{ idx: 1, right: true }, { idx: 3, right: false }], true);
  assert.deepEqual(p.exerciseScores['pa-1'].wrong, [3]);
  p = recordExerciseResult(p, 'pa-1', 5, [{ idx: 3, right: true }], true);
  assert.deepEqual(p.exerciseScores['pa-1'].wrong, []);
  assert.deepEqual(repairProgress({ pins: [] }).exerciseScores, {});
});

test('Beispielsatz mit Übersetzung beim Verbinden', () => {
  const l = normalizeLesson('lektion-3', JSON.parse(readFileSync(new URL('../public/lektion-3.json', import.meta.url))));
  const z = l.testExercises.find((u) => u.id === 'pa-5-verbinden');
  assert.ok(z.example.en.includes('feel nervous') && z.example.de);
});

test('Schreiben: Antwort prüfen ohne Vorschläge', async () => {
  const { typedMatches } = await import('../src/logic.js');
  assert.ok(typedMatches(' Trousers ', 'trousers'));
  assert.ok(typedMatches('scarf.', 'scarf'));
  assert.ok(!typedMatches('trousres', 'trousers'));
  assert.ok(!typedMatches('', 'dress'));
  const l = normalizeLesson('lektion-3', JSON.parse(readFileSync(new URL('../public/lektion-3.json', import.meta.url))));
  const u = l.testExercises.find((x) => x.type === 'schreiben');
  assert.equal(u.items.length, 6);
  assert.ok(u.items.every((it) => it.answer && it.image && it.options.length === 0));
});

test('Fächer: neues und altes Format von lektionen.json', async () => {
  const { normalizeIndex } = await import('../src/logic.js');
  const f = normalizeIndex(JSON.parse(readFileSync(new URL('../public/lektionen.json', import.meta.url))));
  assert.equal(f[0].id, 'englisch');
  assert.deepEqual(f[0].entries.map((e) => e.id), ['lektion-3', 'seite-248', 'lektion-1']);
  assert.ok(f.some((x) => x.id === 'musik'));
  const old = normalizeIndex({ lektionen: [{ id: 'a', datei: 'a.json' }] });
  assert.equal(old.length, 1);
  assert.equal(old[0].name, 'Englisch');
  assert.equal(old[0].lang, 'en-GB');
});

test('Musiktest: Aufgaben nach der Checkliste', async () => {
  const { existsSync } = await import('node:fs');
  const { noteIndex, staffSvg } = await import('../src/staff.js');
  const raw = JSON.parse(readFileSync(new URL('../public/musik-test.json', import.meta.url)));
  const l = normalizeLesson('musik-test', raw);
  assert.equal(l.words.length, 0);
  assert.equal(l.testTitle, 'Fit für den Musiktest');
  assert.equal(l.testExercises.length, raw.probearbeit.length, 'keine Aufgabe verloren');
  for (const u of l.testExercises) {
    const r = raw.probearbeit.find((x) => x.id === u.id);
    assert.equal(u.items.length, r.aufgaben.length, `${u.id}: keine Frage verloren`);
    assert.ok(u.section, `${u.id}: Abschnitt fehlt`);
    if (u.drawing) {
      assert.ok(existsSync(new URL(`../public/${u.drawing.file.split('?')[0]}`, import.meta.url)));
      for (const it of u.items) assert.ok(u.drawing.points[it.point], `${u.id}: Punkt ${it.point}`);
    }
    for (const it of u.items) {
      if (r.aufgaben.some((a) => a.noten)) assert.ok(it.notes.length || !r.aufgaben[u.items.indexOf(it)].noten, `${u.id}: Noten nicht lesbar`);
      if (u.type === 'noten-setzen') assert.ok(noteIndex(it.answer) >= 0);
    }
  }
  const lesen = l.testExercises.find((u) => u.id === 'mu-noten-lesen');
  assert.ok(lesen.fixed);
  assert.deepEqual(lesen.items[0].notes, [0]);
  assert.equal(noteIndex("c''"), 7);
  assert.equal(noteIndex("g'"), 4);
  assert.match(staffSvg({ notes: [{ i: 0 }], pick: { from: 0, to: 7 } }), /data-note="7"/);
  const schreiben = l.testExercises.find((u) => u.id === 'mu-ge-schreiben');
  const { typedMatches } = await import('../src/logic.js');
  const floch = schreiben.items.find((it) => it.answer === 'F-Loch');
  assert.ok(typedMatches('f loch', floch.answer, floch.alts));
  assert.ok(typedMatches('Resonanzkörper', 'Resonanzkörper'));
});
