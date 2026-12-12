import {
  normalizeLesson, splitParts, partRange, speakText, quizOptions, shuffle,
  emptyProgress, repairProgress, isPinned, togglePin, recordQuizAnswer, awardMedals, pickReward,
  toggleSelected, selectionRange, gapOptions, splitExample, speakableText,
  recordExerciseResult, SCORED_TYPES, typedMatches, normalizeIndex,
} from './logic.js';
import { staffSvg, noteIndex, NOTE_NAMES, labelSvg } from './staff.js';

const STORAGE_KEY = 'vokabeltrainer:v1';

function loadStore() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const data = raw ? JSON.parse(raw) : {};
    return data && typeof data === 'object' ? data : {};
  } catch {
    return {};
  }
}

function saveStore(store) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    /* Speicher voll oder gesperrt – die App läuft trotzdem weiter */
  }
}

async function fetchJson(path) {
  const res = await fetch(path, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  return res.json();
}

export function vokabeltrainer() {
  return {
    // ---------- Zustand
    screen: 'start', // start | subject | lesson | cards | quiz | done | medal | list | pins
    loading: true,
    error: '',
    lessons: [],
    subjects: [], // Fächer: { id, name, emoji, lang, lessons }
    subject: null,
    rewards: [],
    store: {},
    lesson: null,

    session: [],
    sessionKind: 'part', // part | pins
    sessionLabel: '',
    index: 0,
    flipped: false,
    revealed: false,
    showExample: false,
    exercise: null,
    exSet: 'uebungen', // 'uebungen' oder 'probe' (Fit für die Klassenarbeit)
    exItem: 0,
    exPicked: null,
    exReveal: false,
    exOptions: [],
    exScore: 0,
    exAnswers: [], // [{ idx, right }] der laufenden Übung
    exBase: null, // ganze Übung, wenn nur die falschen geübt werden
    exLast: null, // Ergebnis für den Ergebnis-Bildschirm
    exTyped: '', // Schreiben: was eingetippt wurde
    exDraft: null, // Noten setzen: angetippte Stelle (noch nicht geprüft)
    exFill: [], // Wörterkasten: [{ picked, right }] je Lücke der aktuellen Frage
    exGone: [], // Wörterkasten: schon richtig benutzte Wörter
    zSel: null, // Verbinden: gewähltes Wort links
    zLinks: {}, // Verbinden: links → rechts
    zChecked: false,
    exResult: '', // Rückseite schon einmal gesehen → Antwort-Knöpfe zeigen
    dir: 'en', // en = Englisch → Deutsch, de = Deutsch → Englisch
    options: [],
    picked: null,
    score: 0,
    total: 0,
    newParts: [],
    reward: null,

    // ---------- Start
    async init() {
      this.store = loadStore();
      try {
        if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
      } catch { /* egal */ }
      try {
        const [index, rewards] = await Promise.all([
          fetchJson('lektionen.json'),
          fetchJson('belohnungen.json').catch(() => ({ belohnungen: [] })),
        ]);
        this.rewards = rewards.belohnungen || [];
        const subjects = normalizeIndex(index);
        this.subjects = await Promise.all(subjects.map(async (f) => {
          const loaded = await Promise.all(f.entries.map(async (e) => {
            try {
              const l = normalizeLesson(e.id, await fetchJson(e.datei));
              return { ...l, lang: l.lang || f.lang, subjectId: f.id };
            } catch {
              return null;
            }
          }));
          return { id: f.id, name: f.name, emoji: f.emoji, lang: f.lang, lessons: loaded.filter(Boolean) };
        }));
        this.lessons = this.subjects.flatMap((f) => f.lessons);
        if (this.subjects.length === 0) this.error = 'Noch kein Fach gefunden.';
      } catch (err) {
        this.error = 'Die Lektionen konnten nicht geladen werden. Bitte Seite neu laden.';
      }
      this.loading = false;
    },

    // ---------- Lernstand
    progressOf(lesson) {
      return repairProgress(this.store[lesson.id]);
    },
    get progress() {
      return this.lesson ? this.progressOf(this.lesson) : emptyProgress();
    },
    setProgress(p) {
      this.store = { ...this.store, [this.lesson.id]: p };
      saveStore(this.store);
    },

    // ---------- Navigation
    go(screen) {
      this.screen = screen;
      window.scrollTo(0, 0);
    },
    back() {
      if (this.screen === 'subject') this.go('start');
      else if (this.screen === 'lesson') this.go(this.subject ? 'subject' : 'start');
      else if (this.screen === 'exercise' || this.screen === 'exresult') this.go('exercises');
      else this.go('lesson');
    },
    openSubject(f) {
      this.subject = f;
      this.go('subject');
    },
    pinCountOfSubject(f) {
      return f.lessons.reduce((n, l) => n + this.pinCountOf(l), 0);
    },
    get lang() {
      return (this.lesson && this.lesson.lang) || (this.subject && this.subject.lang) || 'en-GB';
    },
    openLesson(lesson) {
      this.lesson = lesson;
      this.go('lesson');
    },
    get subtitle() {
      if (!this.lesson) return '';
      if (this.screen === 'lesson') return this.subject ? this.subject.name : '';
      if (['cards', 'quiz', 'gap'].includes(this.screen)) return `${this.lesson.name} · ${this.sessionLabel}`;
      if (['done', 'medal', 'list', 'pins', 'exercises', 'exercise', 'exresult'].includes(this.screen)) return this.lesson.name;
      return '';
    },
    get counter() {
      if (this.screen === 'exercise' && this.exercise && this.exercise.type !== 'zuordnen' && this.exercise.items.length > 1) return `${this.exItem + 1} / ${this.exercise.items.length}`;
      if (['cards', 'quiz', 'gap'].includes(this.screen) && this.session.length) return `${this.index + 1} / ${this.session.length}`;
      return '';
    },
    get title() {
      if (this.screen === 'exercise' || this.screen === 'exresult') return this.exercise?.title || 'Übung';
      const t = { subject: this.subject?.name || '', exercises: this.exSet === 'probe' ? (this.lesson?.testTitle || 'Fit für die Klassenarbeit') : 'Übungen', cards: 'Karteikarten', quiz: 'Quiz', gap: 'Lückensatz', done: 'Fertig', medal: 'Orden', list: `Alle ${this.lesson?.words.length || ''} Wörter`, pins: 'Nochmal üben' };
      return this.screen === 'lesson' ? this.lesson?.name : t[this.screen] || '';
    },

    // ---------- Lektionsseite
    get parts() {
      return this.lesson ? splitParts(this.lesson.words) : [];
    },
    get selected() {
      const max = this.parts.length;
      const sel = this.progress.selected.filter((i) => i < max);
      return sel.length ? sel : [0];
    },
    isSelected(i) {
      return this.selected.includes(i);
    },
    toggleSelected(i) {
      this.setProgress({ ...this.progress, selected: toggleSelected(this.selected, i) });
    },
    selectAll() {
      this.setProgress({ ...this.progress, selected: this.parts.map((_, i) => i) });
    },
    get allSelected() {
      return this.selected.length === this.parts.length;
    },
    get partWords() {
      return this.selected.flatMap((i) => this.parts[i] || []);
    },
    get selectionLabel() {
      return `Wörter ${selectionRange(this.selected, this.lesson.words.length)}`;
    },
    get selectionTitle() {
      if (this.selected.length === 1) return `Teil ${this.selected[0] + 1} von ${this.parts.length}`;
      return this.allSelected ? 'Alle Teile' : `${this.selected.length} von ${this.parts.length} Teilen`;
    },
    partLabel(i) {
      return partRange(i, this.lesson.words.length);
    },
    hasPartMedal(i) {
      return this.progress.partMedals.includes(i);
    },
    get pinnedWords() {
      const p = this.progress;
      return this.lesson ? this.lesson.words.filter((w) => isPinned(p, w)) : [];
    },
    pinCountOf(lesson) {
      return this.progressOf(lesson).pins.length;
    },

    // ---------- Stern („Nochmal üben“)
    pinned(word) {
      return !!word && isPinned(this.progress, word);
    },
    togglePin(word) {
      this.setProgress(togglePin(this.progress, word));
    },

    // ---------- Sprachausgabe
    speak(word) {
      if (!word) return;
      try {
        const u = new SpeechSynthesisUtterance(speakText(word.en));
        u.lang = this.lang;
        u.rate = 0.85;
        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(u);
      } catch { /* kein Ton verfügbar */ }
    },

    // ---------- Übungsrunden
    startSession(kind, words) {
      this.sessionKind = kind;
      this.sessionLabel = kind === 'pins' ? 'Nochmal üben' : this.selectionLabel;
      this.session = shuffle(words);
      this.index = 0;
      this.flipped = false;
      this.revealed = false;
      this.showExample = false;
      this.picked = null;
      this.score = 0;
      this.total = 0;
      this.newParts = [];
    },
    startCards() {
      this.startSession('part', this.partWords);
      this.go('cards');
    },
    startPinCards() {
      this.startSession('pins', this.pinnedWords);
      this.go('cards');
    },
    startQuiz() {
      this.startSession('part', this.partWords);
      this.prepareQuestion();
      this.go('quiz');
    },
    // Lückensatz (zählt nicht für Orden)
    get gapWords() {
      return this.partWords.filter((w) => w.gap);
    },
    startGap() {
      if (!this.gapWords.length) return;
      this.startSession('part', this.gapWords);
      this.prepareGap();
      this.go('gap');
    },
    prepareGap() {
      this.picked = null;
      this.options = gapOptions(this.current, this.session, this.lesson.words);
    },
    get gapParts() {
      const w = this.current;
      return w ? splitExample(w.example, w.gap) : { pre: '', word: '', post: '' };
    },
    pickGap(option) {
      if (this.picked !== null) return;
      this.picked = option;
      this.total += 1;
      if (option === this.current.gap) this.score += 1;
      this.speakSentence(this.current);
    },
    gapState(option) {
      if (this.picked === null) return 'idle';
      if (option === this.current.gap) return 'right';
      if (option === this.picked) return 'wrong';
      return 'idle';
    },
    nextGap() {
      if (this.index < this.session.length - 1) {
        this.index += 1;
        this.prepareGap();
      } else {
        this.newParts = [];
        this.go('done');
      }
    },

    // Übungen (Regeln, Auswahl, freie Aufgaben)
    get exercises() {
      if (!this.lesson) return [];
      return this.exSet === 'probe' ? this.lesson.testExercises : this.lesson.exercises;
    },
    doneCountOf(list) {
      return (list || []).filter((u) => this.exerciseDone(u)).length;
    },
    perfectCountOf(list) {
      return (list || []).filter((u) => this.isPerfect(u)).length;
    },
    openSet(set) {
      this.exSet = set;
      this.exResult = '';
      this.go('exercises');
    },
    exerciseDone(u) {
      return this.progress.exercisesDone.includes(u.id);
    },
    get exercisesDoneCount() {
      return this.exercises.filter((u) => this.exerciseDone(u)).length;
    },
    openExercise(u, onlyWrong = false) {
      const sc = this.scoreOf(u);
      if (onlyWrong && sc && sc.wrong.length && u.type !== 'zuordnen') {
        this.exBase = u;
        this.exercise = { ...u, items: sc.wrong.map((i) => ({ ...u.items[i], idx: i })).filter((it) => it.prompt !== undefined) };
      } else {
        this.exBase = null;
        this.exercise = { ...u, items: u.items.map((it, i) => ({ ...it, idx: i })) };
      }
      this.exAnswers = [];
      this.exGone = []; // Wörterkasten: am Anfang sind alle Wörter da
      this.zSel = null;
      this.zLinks = {};
      this.zChecked = false;
      this.exItem = 0;
      this.exScore = 0;
      this.exResult = '';
      this.prepareExItem();
      this.go('exercise');
    },
    get exCurrent() {
      return this.exercise ? this.exercise.items[this.exItem] || null : null;
    },
    prepareExItem() {
      this.exPicked = null;
      this.exReveal = false;
      this.exTyped = '';
      this.exFill = this.exCurrent && this.exCurrent.gaps ? this.exCurrent.gaps.map(() => null) : [];
      const it = this.exCurrent;
      this.exOptions = it && it.options.length ? (this.exercise.fixed ? [...it.options] : shuffle(it.options)) : [];
      this.exDraft = null;
    },
    get exPromptParts() {
      const p = this.exCurrent ? this.exCurrent.prompt : '';
      const i = p.indexOf('____');
      return i < 0 ? { pre: p, gap: false, post: '' } : { pre: p.slice(0, i), gap: true, post: p.slice(i + 4) };
    },
    exPick(o) {
      if (this.exPicked !== null) return;
      this.exPicked = o;
      this.exReveal = true;
      const right = o === this.exCurrent.answer;
      if (right) this.exScore += 1;
      this.exAnswers.push({ idx: this.exCurrent.idx, right, item: this.exCurrent, picked: o });
      const s = this.exCurrent.sentences[0];
      if (s) this.speakText(s.en);
    },
    // ---------- Schreiben
    exCheckTyped() {
      if (this.exPicked !== null || !this.exTyped.trim()) return;
      const it = this.exCurrent;
      const right = typedMatches(this.exTyped, it.answer, it.alts);
      this.exPicked = this.exTyped.trim();
      this.exReveal = true;
      if (right) this.exScore += 1;
      this.exAnswers.push({ idx: it.idx, right, item: it, picked: this.exPicked });
      if (it.sentences[0]) this.speakText(it.sentences[0].en);
    },
    get exTypedRight() {
      return this.exPicked !== null && typedMatches(this.exPicked, this.exCurrent.answer, this.exCurrent.alts);
    },
    // ---------- Noten und Zeichnungen
    get exStaff() {
      const it = this.exCurrent;
      if (!it || !it.notes || !it.notes.length) return '';
      const slots = Math.max(3, it.notes.length);
      return staffSvg({ notes: it.notes.map((i) => ({ i, value: it.value })), slots, center: true });
    },
    get exSetStaff() {
      // Notenzeile zum Antippen (Noten aufschreiben)
      const it = this.exCurrent;
      if (!it) return '';
      const notes = [];
      if (this.exPicked === null) {
        if (this.exDraft !== null) notes.push({ i: this.exDraft, color: '#2459D6' });
      } else {
        const right = noteIndex(it.answer);
        const picked = noteIndex(this.exPicked);
        if (picked === right) notes.push({ i: right, color: '#2459D6' });
        else notes.push({ i: picked, color: '#C2560C' }, { i: right, color: '#2459D6' });
      }
      return staffSvg({ notes, slots: 2, center: true, pick: this.exPicked === null ? { from: 0, to: 7 } : null });
    },
    exStaffTap(e) {
      if (this.exPicked !== null) return;
      const t = e.target.closest('[data-note]');
      if (t) this.exDraft = Number(t.dataset.note);
    },
    exCheckNote() {
      if (this.exPicked !== null || this.exDraft === null) return;
      const it = this.exCurrent;
      const right = this.exDraft === noteIndex(it.answer);
      this.exPicked = NOTE_NAMES[this.exDraft];
      this.exReveal = true;
      if (right) this.exScore += 1;
      this.exAnswers.push({ idx: it.idx, right, item: it, picked: this.exPicked });
    },
    get exNoteRight() {
      return this.exPicked !== null && this.exCurrent && noteIndex(this.exPicked) === noteIndex(this.exCurrent.answer);
    },
    get exMarker() {
      // Beschriftungslinie auf der Zeichnung für die aktuelle Frage
      const d = this.exercise && this.exercise.drawing;
      const it = this.exCurrent;
      if (!d || !it || !it.point || !d.points[it.point]) return '';
      const p = d.points[it.point];
      if (p.length < 4) return '';
      let state = 'open';
      if (this.exPicked !== null) {
        const right = this.exercise.type === 'schreiben' ? this.exTypedRight : this.exFill.every((f) => f && f.right);
        state = right ? 'right' : 'wrong';
      }
      return labelSvg(d.view, p, this.exPicked === null ? '' : it.point, state);
    },
    // ---------- Wörterkasten
    get exBank() {
      if (!this.exercise) return [];
      const now = this.exFill.filter((f) => f && f.right).map((f) => f.picked);
      return this.exercise.bank.filter((w) => !this.exGone.includes(w) && !now.includes(w));
    },
    get exGapIndex() {
      return this.exFill.indexOf(null);
    },
    get exPromptPieces() {
      // Satz in Text und Lücken zerlegen: [{ text }, { gap: 0 }, { text }, …]
      const parts = (this.exCurrent ? this.exCurrent.prompt : '').split('____');
      const out = [];
      parts.forEach((t, i) => { if (t) out.push({ text: t }); if (i < parts.length - 1) out.push({ gap: i }); });
      return out;
    },
    exGapAnswer(gi) {
      // richtige Lösung für eine Lücke; bei beliebiger Reihenfolge das Wort, das noch fehlt
      const it = this.exCurrent;
      if (!it.anyOrder) return it.gaps[gi];
      const used = this.exFill.filter((f) => f && f.right).map((f) => f.picked);
      const rest = it.gaps.filter((g) => !used.includes(g));
      const wrongBefore = this.exFill.slice(0, gi).filter((f) => f && !f.right).length;
      return rest[wrongBefore] || it.gaps[gi];
    },
    bankPick(w) {
      const gi = this.exGapIndex;
      if (gi < 0 || this.exPicked !== null) return;
      const it = this.exCurrent;
      const used = this.exFill.filter((f) => f && f.right).map((f) => f.picked);
      const right = it.anyOrder ? it.gaps.includes(w) && !used.includes(w) : w === it.gaps[gi];
      this.exFill = this.exFill.map((f, i) => (i === gi ? { picked: w, right } : f));
      if (this.exFill.includes(null)) return;
      // alle Lücken gefüllt → Frage auswerten
      const allRight = this.exFill.every((f) => f.right);
      this.exPicked = this.exFill.map((f) => f.picked).join(' … ');
      this.exReveal = true;
      if (allRight) this.exScore += 1;
      this.exGone = [...this.exGone, ...this.exFill.filter((f) => f.right).map((f) => f.picked)];
      this.exAnswers.push({ idx: it.idx, right: allRight, item: it, picked: this.exPicked });
      if (it.sentences[0]) this.speakText(it.sentences[0].en);
    },
    // ---------- Verbinden
    zNum(l) {
      return this.exercise.left.indexOf(l) + 1;
    },
    zLeftOf(r) {
      return Object.keys(this.zLinks).find((l) => this.zLinks[l] === r) || null;
    },
    zTapLeft(l) {
      if (this.zChecked) return;
      this.zSel = this.zSel === l ? null : l;
    },
    zTapRight(r) {
      if (this.zChecked) return;
      const links = { ...this.zLinks };
      const prev = this.zLeftOf(r);
      if (!this.zSel) {
        if (prev) delete links[prev]; // ohne Auswahl: Verbindung lösen
        this.zLinks = links;
        return;
      }
      if (prev) delete links[prev];
      links[this.zSel] = r;
      this.zLinks = links;
      this.zSel = null;
    },
    get zReady() {
      return this.exercise && this.exercise.right.every((r) => this.zLeftOf(r));
    },
    zLeftState(l) {
      if (!this.zChecked) return this.zSel === l ? 'sel' : (this.zLinks[l] ? 'linked' : 'idle');
      const pair = this.exercise.items.find((it) => it.prompt === l);
      if (!this.zLinks[l]) return pair ? 'wrong' : 'idle';
      return pair && pair.answer === this.zLinks[l] ? 'right' : 'wrong';
    },
    zRightState(r) {
      const l = this.zLeftOf(r);
      if (!this.zChecked) return l ? 'linked' : 'idle';
      return l && this.zLeftState(l) === 'right' ? 'right' : 'wrong';
    },
    zCheck() {
      if (!this.zReady || this.zChecked) return;
      this.zChecked = true;
      this.exercise.items.forEach((it) => {
        const right = this.zLinks[it.prompt] === it.answer;
        if (right) this.exScore += 1;
        this.exAnswers.push({ idx: it.idx, right, item: { ...it, answer: `${it.prompt} – ${it.answer}` }, picked: `${it.prompt} – ${this.zLinks[it.prompt] || '?'}` });
      });
    },
    exState(o) {
      if (this.exPicked === null) return 'idle';
      if (o === this.exCurrent.answer) return 'right';
      if (o === this.exPicked) return 'wrong';
      return 'idle';
    },
    get exIsLast() {
      return !this.exercise || this.exItem >= this.exercise.items.length - 1;
    },
    exNext() {
      if (!this.exIsLast) {
        this.exItem += 1;
        this.prepareExItem();
        return;
      }
      this.finishExercise();
    },
    finishExercise() {
      const u = this.exercise;
      if (!SCORED_TYPES.includes(u.type)) {
        if (!this.exerciseDone(u)) this.setProgress({ ...this.progress, exercisesDone: [...this.progress.exercisesDone, u.id] });
        this.exResult = `${u.title}: geschafft`;
        this.go('exercises');
        return;
      }
      const full = this.exBase || u;
      this.setProgress(recordExerciseResult(this.progress, u.id, full.items.length, this.exAnswers, !!this.exBase));
      const sc = this.scoreOf(full);
      this.exLast = {
        exercise: full,
        right: this.exScore,
        asked: this.exAnswers.length,
        mistakes: this.exAnswers.filter((a) => !a.right),
        retry: !!this.exBase,
        total: sc.total,
        totalRight: sc.total - sc.wrong.length,
      };
      this.exResult = '';
      this.go('exresult');
    },
    scoreOf(u) {
      const sc = this.progress.exerciseScores?.[u.id];
      if (!sc) return null;
      // Falls die Übung inzwischen weniger Fragen hat
      const wrong = sc.wrong.filter((i) => i < u.items.length);
      return { total: u.items.length, wrong };
    },
    isPerfect(u) {
      const sc = this.scoreOf(u);
      return SCORED_TYPES.includes(u.type) ? !!sc && sc.wrong.length === 0 : this.exerciseDone(u);
    },
    isScored(u) {
      return SCORED_TYPES.includes(u.type);
    },
    exListState(u) {
      // Haken nur, wenn alles richtig (Klassenarbeit) bzw. erledigt (Übungen)
      return this.exSet === 'probe' ? this.isPerfect(u) : this.exerciseDone(u);
    },
    exFilled(item) {
      const i = item.prompt.indexOf('____');
      return i < 0 ? item.prompt : item.prompt.slice(0, i) + item.answer + item.prompt.slice(i + 4);
    },
    speakText(text) {
      try {
        const u = new SpeechSynthesisUtterance(speakableText(text));
        u.lang = this.lang;
        u.rate = 0.85;
        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(u);
      } catch { /* kein Ton verfügbar */ }
    },

    // Beispiel auf der Karteikarte
    get exampleParts() {
      const w = this.current;
      return w ? splitExample(w.example, w.gap) : { pre: '', word: '', post: '' };
    },
    speakSentence(word) {
      if (!word || !word.gap) return;
      try {
        const u = new SpeechSynthesisUtterance(word.example);
        u.lang = this.lang;
        u.rate = 0.85;
        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(u);
      } catch { /* kein Ton verfügbar */ }
    },

    get current() {
      return this.session[this.index] || null;
    },
    get progressPercent() {
      if (!this.session.length) return '0%';
      const done = this.index + ((this.screen === 'quiz' || this.screen === 'gap') && this.picked !== null ? 1 : 0);
      return `${Math.round((done / this.session.length) * 100)}%`;
    },

    // Karteikarten
    get cardFront() {
      const w = this.current;
      if (!w) return '';
      const showEnglish = (this.dir === 'en') !== this.flipped;
      return showEnglish ? w.en : w.de;
    },
    get showSpell() {
      const w = this.current;
      return !!(w && w.spell) && ((this.dir === 'en' && !this.flipped) || (this.dir === 'de' && this.flipped));
    },
    setDir(dir) {
      this.dir = dir;
      this.flipped = false;
      this.revealed = false;
    },
    flip() {
      // beliebig oft hin- und herdrehen
      this.flipped = !this.flipped;
      if (this.flipped) this.revealed = true;
      if ((this.dir === 'en') !== this.flipped) this.speak(this.current);
    },
    answerCard(knew) {
      if (knew && this.pinned(this.current)) return; // mit Stern gilt das Wort als „noch nicht gewusst“
      this.total += 1;
      if (knew) this.score += 1;
      if (this.index < this.session.length - 1) {
        this.index += 1;
        this.flipped = false;
        this.revealed = false;
        this.showExample = false;
      } else {
        this.go('done');
      }
    },

    // Quiz (nur hier gibt es Orden)
    prepareQuestion() {
      this.picked = null;
      this.options = quizOptions(this.current, this.session, this.lesson.words);
      this.$nextTick?.(() => this.speak(this.current));
    },
    pick(option) {
      if (this.picked !== null) return;
      const word = this.current;
      const correct = option === word.de;
      this.picked = option;
      this.total += 1;
      if (correct) this.score += 1;
      this.setProgress(recordQuizAnswer(this.progress, word, correct));
    },
    optionState(option) {
      if (this.picked === null) return 'idle';
      if (option === this.current.de) return 'right';
      if (option === this.picked) return 'wrong';
      return 'idle';
    },
    get pickedRight() {
      return this.picked !== null && this.picked === this.current?.de;
    },
    nextQuestion() {
      if (this.index < this.session.length - 1) {
        this.index += 1;
        this.prepareQuestion();
        return;
      }
      const result = awardMedals(this.progress, this.lesson.words);
      this.setProgress(result.progress);
      this.newParts = result.newParts;
      if (result.newMedal) {
        this.reward = this.lesson.reward || pickReward(this.rewards);
        this.go('medal');
      } else {
        this.go('done');
      }
    },
    get newPartLabel() {
      if (!this.newParts.length) return '';
      return this.newParts.map((i) => `Wörter ${this.partLabel(i)}`).join(' und ');
    },
  };
}
