// feat/skip-redistribute – Übungen überspringen ohne Volumenloch
export const title = 'Überspringen · Umverteilung auf denselben Muskel';

const plain = (x) => JSON.parse(JSON.stringify(x));
const RDL = 'Rumänisches Kreuzheben (LH)';

// fix/no-rdl: RDL steht nicht mehr in plan3plus1(). Die Überspringen-Mechanik wird
// weiter am Beispiel RDL geprüft – mit einem Nutzer, der RDL macht (excludedEx: [])
// und dem alten Lower-Tag (RDL 3×8-10, Beinbeuger 2×10-12).
function legacy3plus1(loadApp) {
  const p = plain(loadApp({}).plan3plus1());
  const wed = p.find((d) => d.id === 'wed');
  wed.ex.splice(1, 0, { n: 'Rumänisches Kreuzheben (LH)', s: '3×8-10', note: 'RIR 2-3' });
  const bb = wed.ex.find((e) => e.n === 'Beinbeuger (Maschine liegend)'); bb.s = '2×10-12'; bb.note = 'RIR 2';
  return p;
}
const RDL_USER = { excludedEx: [] };

// Lower aus plan3plus1 am Mittwoch starten, aktuelle Übung = name
function lowerAt(loadApp, name, extra = {}, now = '2026-10-28T08:00:00Z') {
  const PLAN = legacy3plus1(loadApp);
  const c = loadApp({ user: RDL_USER, plan: PLAN, history: [], ...extra }, { now });
  c.startWorkout('wed');
  const s = c.AppState.activeSession;
  if (name) s.currentIdx = s.exercises.findIndex((e) => e.n === name);
  return { c, s };
}
const setsOf = (s, n) => s.exercises.find((e) => e.n === n).sets.length;

export default function ({ test, assert, loadApp }) {
  // ── 1 Überspringen-Button ──
  test('1 Button "Überspringen" mit Pflicht-Auswahl des Grundes, gespeichert als skipped', () => {
    const { c, s } = lowerAt(loadApp, RDL);
    c.renderWorkout();
    let html = c.document.getElementById('workoutContent').innerHTML;
    assert.match(html, /id="skipBtn"/);
    assert.doesNotMatch(html, /data-skip-reason/);
    c.skipAskOpen();
    html = c.document.getElementById('workoutContent').innerHTML;
    for (const r of ['Mag ich nicht', 'Gerät belegt', 'Schmerz/Unwohlsein']) assert.match(html, new RegExp(`data-skip-reason="[a-z]+"[^>]*>${r.replace('/', '\\/')}<`));
    assert.equal(c.skipExercise(s.currentIdx, 'egal'), null, 'ohne gültigen Grund kein Überspringen');
    const idx = s.currentIdx;
    c.chooseSkipReason('pain');
    assert.deepEqual(plain(s.skipped), [{ ex: RDL, reason: 'pain', sets: 3 }]);
    assert.equal(s.exercises[idx].done, true);
    assert.equal(s.currentIdx, idx + 1, 'weiter zur nächsten Übung');
    // Beenden: skipped landet in der Historie, keine Sätze der übersprungenen Übung
    c.finishWorkout();
    const h = c.AppState.history[c.AppState.history.length - 1];
    assert.deepEqual(plain(h.skipped), [{ ex: RDL, reason: 'pain', sets: 3 }]);
    assert.ok(!h.sets.some((x) => x.ex === RDL));
  });

  // ── 2 Umverteilung ──
  test('2 Lower: RDL "Mag ich nicht" → Beinbeuger liegend 2 → 4 Sätze, Nordic und Beinstrecker unverändert', () => {
    const { c, s } = lowerAt(loadApp, RDL);
    const before = { nordic: setsOf(s, 'Nordic Curl (Beinbizeps)'), strecker: setsOf(s, 'Beinstrecker') };
    assert.equal(setsOf(s, 'Beinbeuger (Maschine liegend)'), 2);
    c.skipExercise(s.currentIdx, 'dislike');
    assert.equal(setsOf(s, 'Beinbeuger (Maschine liegend)'), 4);
    assert.equal(setsOf(s, 'Nordic Curl (Beinbizeps)'), before.nordic, 'Nordic nie aufstocken');
    assert.equal(setsOf(s, 'Beinstrecker'), before.strecker, 'nie auf andere Muskeln');
    assert.match(s.skipNotes[0], /^RDL übersprungen → Beinbeuger \+2 Sätze \(Hamstrings\)\./);
    // neue Sätze sind mit dem Coach-Vorschlag vorbelegt
    const bb = s.exercises.find((e) => e.n === 'Beinbeuger (Maschine liegend)');
    assert.equal(bb.sets[3].w, bb.sets[0].w);
    c.renderWorkout();
    assert.match(c.document.getElementById('workoutContent').innerHTML, /RDL übersprungen → Beinbeuger \+2 Sätze \(Hamstrings\)/);
  });

  test('2 Ohne passende Übung: Volumen offen → nächstes Training der Woche mit gleichem Muskel +2, nicht in der Folgewoche', () => {
    const PLAN = legacy3plus1(loadApp);
    const SK = 'Seitheben (Kabel)';
    // Mo Upper A: Seitheben (Kabel) ist dort die einzige Schulterübung
    const c = loadApp({ user: RDL_USER, plan: plain(PLAN), history: [] }, { now: '2026-10-26T16:00:00Z' });
    c.startWorkout('mon');
    let s = c.AppState.activeSession;
    const before = plain(s.exercises.map((e) => [e.n, e.sets.length]));
    c.skipExercise(s.exercises.findIndex((e) => e.n === SK), 'dislike');
    assert.deepEqual(plain(s.exercises.filter((e) => e.n !== SK).map((e) => [e.n, e.sets.length])), before.filter((x) => x[0] !== SK), 'nichts auf andere Muskeln');
    assert.match(s.skipNotes[0], /^Seitheben übersprungen → heute keine passende Übung\. Volumen offen: 3 Sätze Schulter/);
    c.finishWorkout();
    assert.deepEqual(plain(c.weekOpenVolume('2026-10-27T08:00:00Z')), { schulter: 3 });
    // Mi Lower (keine Schulter): nichts
    c.__harness.setNow('2026-10-28T16:00:00Z');
    c.startWorkout('wed');
    s = c.AppState.activeSession;
    assert.equal(s.volPaid, undefined);
    c.abortWorkout(); c.abortWorkout();
    // Sa Upper B: +2 Sätze, Dehnung zuerst (Seitheben am Kabel)
    c.__harness.setNow('2026-10-31T10:00:00Z');
    c.startWorkout('sat');
    s = c.AppState.activeSession;
    assert.equal(setsOf(s, SK), 5, 'Seitheben (Kabel) 3 → 5');
    assert.equal(setsOf(s, 'Schulterdrücken (KH sitzend)'), 3);
    assert.equal(setsOf(s, 'Face Pulls (Kabel)'), 2);
    assert.match(s.skipNotes.join(' '), /Volumen offen aus dieser Woche: Seitheben \+2 Sätze \(Schulter\)/);
    s.exercises.forEach((e) => e.sets.forEach((st) => { st.done = true; }));
    c.finishWorkout();
    assert.deepEqual(plain(c.weekOpenVolume('2026-11-01T08:00:00Z')), { schulter: 1 });
    // Folgewoche: nichts übertragen
    c.__harness.setNow('2026-11-02T16:00:00Z');
    assert.deepEqual(plain(c.weekOpenVolume()), {});
    c.startWorkout('mon');
    assert.equal(setsOf(c.AppState.activeSession, SK), 3);
    assert.equal(c.AppState.activeSession.volPaid, undefined);
  });

  test('2 Gewichtete Hamstring-Sätze pro Session nie über 10; sitzend vor liegend', () => {
    const day = { id: 'wed', type: 'gym', name: 'Lower', ex: [
      { n: RDL, s: '4×8-10' }, { n: 'Beinbeuger (Maschine liegend)', s: '3×10-12' },
      { n: 'Beinbeuger (Maschine sitzend)', s: '3×10-12' }, { n: 'Hip Thrust (LH)', s: '3×8-12' }] };
    const PLAN = legacy3plus1(loadApp).map((d) => (d.id === 'wed' ? day : d));
    const c = loadApp({ user: RDL_USER, plan: PLAN, history: [] }, { now: '2026-10-28T08:00:00Z' });
    c.startWorkout('wed');
    const s = c.AppState.activeSession;
    c.skipExercise(0, 'dislike');
    assert.ok(c.sessionMuscleSets(s, 'hams') <= 10, `hams ${c.sessionMuscleSets(s, 'hams')}`);
    assert.equal(setsOf(s, 'Beinbeuger (Maschine sitzend)'), 5, 'Dehnung zuerst');
    assert.equal(setsOf(s, 'Beinbeuger (Maschine liegend)'), 3, 'Grenze 10 erreicht');
    assert.deepEqual(plain(s.volOpen), { hams: 2 });
    // jede Übung des 3+1-Lower einzeln überspringen: nie über 10
    for (const name of legacy3plus1(loadApp).find((d) => d.id === 'wed').ex.map((e) => e.n)) {
      for (const reason of ['dislike', 'busy']) {
        const { c: c2, s: s2 } = lowerAt(loadApp, name);
        c2.skipExercise(s2.currentIdx, reason);
        assert.ok(c2.sessionMuscleSets(s2, 'hams') <= 10, name);
      }
    }
  });

  // ── 3 Gerät belegt ──
  test('3 Gerät belegt: erst Alternativen aus der Familie, dann erst umverteilen', () => {
    const { c, s } = lowerAt(loadApp, RDL);
    const idx = s.currentIdx;
    c.skipAskOpen();
    c.chooseSkipReason('busy');
    assert.equal(s.skipped, undefined, 'noch nicht übersprungen');
    c.renderWorkout();
    const html = c.document.getElementById('workoutContent').innerHTML;
    assert.match(html, /Gerät belegt – Alternative für heute/);
    assert.match(html, /data-skip-alt="0"/);
    assert.doesNotMatch(html, /data-skip-alt="\d"[^>]*>Beinbeuger \(Maschine liegend\)/, 'schon in der Session');
    assert.match(html, /Keine Alternative – Sätze umverteilen/);
    const alts = c.sessionAlternatives(s, idx).map((a) => a.n);
    assert.ok(!alts.includes(RDL) && !alts.includes('Nordic Curl (Beinbizeps)'));
    // Alternative wählen: nur heute, Plan bleibt
    const alt = c.chooseSkipAlt(0);
    assert.equal(s.exercises[idx].n, alts[0]);
    assert.equal(alt.sets.length, 3);
    assert.equal(c.AppState.plan.find((d) => d.id === 'wed').ex[1].n, RDL, 'Plan unverändert');
    assert.equal(setsOf(s, 'Beinbeuger (Maschine liegend)'), 2, 'keine Umverteilung');
    assert.match(s.skipNotes[0], /^Gerät belegt: RDL → /);
    // ohne Alternative: umverteilen
    const b = lowerAt(loadApp, RDL);
    b.c.skipAskOpen(); b.c.chooseSkipReason('busy'); b.c.chooseSkipReason('busy');
    assert.deepEqual(plain(b.s.skipped), [{ ex: RDL, reason: 'busy', sets: 3 }]);
    assert.equal(setsOf(b.s, 'Beinbeuger (Maschine liegend)'), 4);
  });

  // ── 4 Schmerz/Unwohlsein ──
  test('4 Grund "Schmerz": keine Umverteilung, Hinweis jetzt und beim nächsten Mal', () => {
    const { c, s } = lowerAt(loadApp, RDL);
    const before = plain(s.exercises.map((e) => [e.n, e.sets.length])).filter((x) => x[0] !== RDL);
    c.skipExercise(s.currentIdx, 'pain');
    assert.deepEqual(plain(s.exercises.map((e) => [e.n, e.sets.length])).filter((x) => x[0] !== RDL), before);
    assert.equal(s.volOpen, undefined, 'auch kein offenes Volumen');
    assert.match(s.skipNotes[0], /Bei wiederkehrenden Schmerzen abklären lassen\.$/);
    c.finishWorkout();
    // nächste Woche: Hinweis am RDL, bis er wieder trainiert wurde
    c.__harness.setNow('2026-11-04T08:00:00Z');
    const sug = c.coachSuggestion(RDL, '3×8-10');
    assert.match(sug.hint, /^Zuletzt wegen Schmerz übersprungen – leichter starten oder ersetzen\./);
    c.startWorkout('wed');
    assert.match(c.AppState.activeSession.exercises.find((e) => e.n === RDL).coach.hint, /Zuletzt wegen Schmerz übersprungen/);
    assert.doesNotMatch(c.coachSuggestion('Beinbeuger (Maschine liegend)', '2×10-12').hint, /Schmerz/);
    c.AppState.activeSession.exercises.forEach((e) => e.sets.forEach((st) => { st.w = st.w || '60'; st.r = st.r || '8'; st.done = true; }));
    c.finishWorkout();
    assert.doesNotMatch(c.coachSuggestion(RDL, '3×8-10').hint, /Schmerz/, 'nach normalem Training weg');
  });

  // ── 6 Familien ergänzen ──
  test('6 Hamstring-Familie: Hyperextension 45° und Kabel Pull-Through (hams 1.0, glutes 0.5)', () => {
    const c = loadApp({});
    const fam = c.EXERCISE_FAMILIES.find((f) => f.id === 'hamstring');
    const v = (n) => fam.variants.find((x) => x.n === n);
    assert.equal(v('Hyperextension 45° (Hamstring-Fokus)').s.replace('–', '-'), '3×10-15');
    assert.equal(v('Kabel Pull-Through').s.replace('–', '-'), '3×12-15');
    for (const n of ['Hyperextension 45° (Hamstring-Fokus)', 'Kabel Pull-Through']) {
      assert.deepEqual(plain(c.musclesFor(n)), [{ m: 'hams', w: 1 }, { m: 'glutes', w: 0.5 }], n);
      assert.equal(c.findFamilyFor(n).id, 'hamstring');
    }
    // Ersatz für Hüftstrecker: Beinbeuger sitzend vor liegend, Nordic zuletzt
    const alts = c.familyAlternatives(RDL).map((a) => a.n);
    assert.ok(alts.indexOf('Beinbeuger (Maschine sitzend)') < alts.indexOf('Beinbeuger (Maschine liegend)'));
    assert.ok(alts.indexOf('Hyperextension 45° (Hamstring-Fokus)') < alts.indexOf('Beinbeuger (Maschine sitzend)'));
    assert.equal(alts[alts.length - 1], 'Nordic Curl (Beinbizeps)');
    assert.ok(alts.every((a) => /^[^–]*$/.test(c.familyAlternatives(RDL).find((x) => x.n === a).s)), 'Plan-Format mit Bindestrich');
    assert.equal(c.familyAlternatives('Beinbeuger (Maschine liegend)')[0].n, 'Beinbeuger (Maschine sitzend)', 'sonst Familienreihenfolge');
  });

  // ── 5 Dauerhaft ersetzen ──
  // Lower mit RDL "Mag ich nicht" an den Mittwochen dates (über die App selbst)
  function dislikedRdl(dates) {
    const PLAN = legacy3plus1(loadApp);
    const c = loadApp({ user: RDL_USER, plan: PLAN, history: [], prs: { [RDL]: 120 } }, { now: `${dates[0]}T16:00:00Z` });
    for (const d of dates) {
      c.__harness.setNow(`${d}T16:00:00Z`);
      c.startWorkout('wed');
      const s = c.AppState.activeSession;
      c.skipExercise(s.exercises.findIndex((e) => e.n === RDL), 'dislike');
      s.exercises.forEach((e) => e.sets.forEach((st) => { st.w = st.w || '50'; st.r = st.r || '10'; st.done = true; }));
      c.finishWorkout();
    }
    c.__harness.setNow(`${dates[dates.length - 1]}T20:00:00Z`);
    return c;
  }

  test('5 Einmal "Mag ich nicht" → noch keine Karte', () => {
    const c = dislikedRdl(['2026-10-21']);
    assert.equal(c.permanentReplaceSuggestion(), null);
  });

  test('5 Zweimal "Mag ich nicht" → Karte "RDL dauerhaft ersetzen?" mit Hyperextension 45°, Plan erst nach Bestätigung', () => {
    const c = dislikedRdl(['2026-10-21', '2026-10-28']);
    const sg = c.permanentReplaceSuggestion();
    assert.equal(sg.ex, RDL);
    assert.equal(sg.count, 2);
    assert.ok(sg.options.some((o) => o.n === 'Hyperextension 45° (Hamstring-Fokus)'));
    assert.equal(sg.target.n, 'Beinbeuger (Maschine liegend)');
    c.renderSmartNotifs();
    const card = c.document.getElementById('smartNotifs').innerHTML;
    assert.match(card, /RDL dauerhaft ersetzen\?/);
    assert.match(card, /Hyperextension 45° \(Hamstring-Fokus\)/);
    c.offerPermanentReplace();
    const dlg = c.document.getElementById('appDialog').innerHTML;
    assert.match(dlg, /RDL dauerhaft ersetzen\?/);
    assert.match(dlg, /choosePermanentReplace\(\d\)[^>]*>Hyperextension 45° \(Hamstring-Fokus\) · 3×10-15/);
    assert.match(dlg, /Entfernen und Sätze auf Beinbeuger \(Maschine liegend\) verteilen/);
    const histLen = c.AppState.history.length, prs = plain(c.AppState.prs);
    c.choosePermanentReplace(sg.options.findIndex((o) => o.n === 'Hyperextension 45° (Hamstring-Fokus)'));
    const lower = () => c.AppState.plan.find((d) => d.id === 'wed').ex.map((e) => `${e.n} ${e.s}`);
    assert.ok(lower().includes(`${RDL} 3×8-10`), 'vor der Bestätigung unverändert');
    assert.match(c.document.getElementById('appDialog').innerHTML, /RDL durch Hyperextension 45° \(Hamstring-Fokus\) ersetzen\?/);
    c.confirmDialogOk();
    assert.ok(lower().includes('Hyperextension 45° (Hamstring-Fokus) 3×10-15'));
    assert.ok(!lower().some((x) => x.startsWith(RDL)));
    assert.equal(c.AppState.history.length, histLen, 'Historie bleibt');
    assert.deepEqual(plain(c.AppState.prs), prs, 'PRs bleiben');
    assert.equal(c.permanentReplaceSuggestion(), null, 'erledigt');
  });

  test('5 Entfernen verteilt die Sätze auf den Beinbeuger; "Nein, danke" fragt erst nach dem nächsten Mal wieder', () => {
    const c = dislikedRdl(['2026-10-21', '2026-10-28']);
    const sg = c.permanentReplaceSuggestion();
    c.offerPermanentReplace();
    c.choosePermanentReplace(sg.options.length);
    c.confirmDialogOk();
    const lower = c.AppState.plan.find((d) => d.id === 'wed').ex;
    assert.ok(!lower.some((e) => e.n === RDL));
    assert.equal(lower.find((e) => e.n === 'Beinbeuger (Maschine liegend)').s, '4×10-12');
    assert.equal(lower.find((e) => e.n === 'Nordic Curl (Beinbizeps)').s, '2×4-6');
    // Ablehnen
    const d = dislikedRdl(['2026-10-21', '2026-10-28']);
    d.declinePermanentReplace();
    assert.equal(d.permanentReplaceSuggestion(), null);
    d.__harness.setNow('2026-11-04T16:00:00Z');
    d.startWorkout('wed');
    d.skipExercise(d.AppState.activeSession.exercises.findIndex((e) => e.n === RDL), 'dislike');
    d.finishWorkout();
    assert.equal(d.permanentReplaceSuggestion().count, 3);
  });
}
