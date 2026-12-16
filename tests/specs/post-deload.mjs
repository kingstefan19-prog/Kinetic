// fix/post-deload – Deload-Einheiten erkennen, Rückkehr aufs Arbeitsgewicht,
// Plateau-Hinweis ab > 12 Wdh, Rotation nach längster Pause. Synthetische Daten.
export const title = 'Nach dem Deload · Stagnation, Rückkehr, Plateau-Hinweis, Rotation';

const plain = (x) => JSON.parse(JSON.stringify(x));

export default function ({ test, assert, loadApp }) {
  const BANK = 'Bankdrücken (LH)', KB = 'Kniebeuge (LH)';
  const S = (d, sets, extra = {}) => Object.assign({ ts: Date.parse(d + 'T17:00:00'), dayName: 'GK', durationMs: 3e6, volume: 0, sets }, extra);
  const set = (ex, w, r, rpe, n) => Array.from({ length: n }, () => ({ ex, w, r, rpe }));
  // 3 Wochen Aufbau, Deload-Woche (−10 %, RPE 6), danach 1 Session auf Deload-Niveau
  const HIST = () => [
    S('2026-11-09', [...set(BANK, 100, 6, 8, 4), ...set(KB, 160, 5, 8, 4)]),
    S('2026-11-16', [...set(BANK, 102.5, 6, 8, 4), ...set(KB, 162.5, 5, 8, 4)]),
    S('2026-11-23', [...set(BANK, 105, 6, 8.5, 4), ...set(KB, 165, 6, 8, 4)]),
    S('2026-11-30', [...set(BANK, 95, 3, 6, 3), ...set(KB, 150, 3, 6, 3)]),          // Deload (ohne Kennzeichen)
    S('2026-12-10', [...set(BANK, 95, 4, 7, 4), ...set(KB, 150, 4, 7, 4)]),          // danach auf Deload-Niveau
  ];
  const PLAN = () => [{ id: 'gk', type: 'gym', name: 'GK', ex: [{ n: BANK, s: '4×3-6' }, { n: KB, s: '4×3-6' }] }];
  const app = (extra = {}) => loadApp({ plan: PLAN(), history: HIST(), meso: { start: Date.parse('2026-12-07T00:00:00') }, ...extra }, { now: '2026-12-16T18:00:00' });

  test('F1 Deload-Einheiten werden erkannt (Kennzeichen oder Muster −10 %, RPE ≤ 6,5)', () => {
    const c = app();
    const h = c.AppState.history;
    assert.deepEqual(plain(h.map((e) => c.isDeloadSession(e))), [false, false, false, true, false]);
    assert.equal(c.isDeloadSession(Object.assign({}, h[2], { deload: true })), true, 'Kennzeichen');
    // leichte Session mit RPE 8 ist kein Deload
    assert.equal(c.isDeloadSession(S('2026-12-01', set(BANK, 90, 8, 8, 3))), false);
  });

  test('F1 Kein Deload-Alarm direkt nach dem Deload; Trend ohne Deload-Einheiten', () => {
    const c = app();
    c.mesoWeek = () => 2; c.deloadActive = () => false;
    assert.deepEqual(plain(c.stalledLifts()), [], 'nur Sessions im aktuellen Zyklus, ohne Deload');
    assert.equal(c.needsDeload(), null);
    assert.equal(c.e1rmHistory(BANK, { noDeload: true }).length, 4);
    assert.equal(c.e1rmHistory(BANK).length, 5, 'Verlaufsanzeige bleibt vollständig');
  });

  test('F1 finishWorkout kennzeichnet Einheiten während eines Deloads', () => {
    const c = app();
    c.deloadActive = () => true;
    c.startWorkout('gk', { fromRec: true });
    const s = c.AppState.activeSession;
    s.exercises.forEach((e) => e.sets.forEach((st) => { st.w = '90'; st.r = '5'; st.rpe = '6'; st.done = true; }));
    c.finishWorkout();
    assert.equal(c.AppState.history[c.AppState.history.length - 1].deload, true);
  });

  test('F2 Nach dem Deload zurück aufs Arbeitsgewicht von davor (1 Wdh weniger)', () => {
    const c = app();
    const b = c.coachSuggestion(BANK, '4×3-6');
    assert.equal(b.weight, 105);
    assert.equal(b.reps, 5);
    assert.match(b.hint, /Nach dem Deload zurück aufs Arbeitsgewicht von davor \(105 kg × 6\)/);
    const k = c.coachSuggestion(KB, '4×3-6');
    assert.equal(k.weight, 165);
    assert.equal(k.reps, 5);
  });

  test('F2 Grenzen: harte Einheit danach → nur ein Schritt; schon zurück → normal; nach 21 Tagen → normal', () => {
    // letzte Einheit nach dem Deload war schon hart (RPE 9)
    const hard = HIST(); hard[4] = S('2026-12-10', [...set(BANK, 95, 4, 9, 4), ...set(KB, 150, 4, 9, 4)]);
    const c1 = app({ history: hard });
    assert.equal(c1.coachSuggestion(BANK, '4×3-6').weight, 97.5);
    // schon wieder auf 105 → normale Progression
    const back = HIST(); back[4] = S('2026-12-10', [...set(BANK, 105, 5, 8, 4), ...set(KB, 165, 5, 8, 4)]);
    assert.doesNotMatch(app({ history: back }).coachSuggestion(BANK, '4×3-6').hint || '', /Nach dem Deload/);
    // Deload länger als 21 Tage her
    const old = loadApp({ plan: PLAN(), history: HIST() }, { now: '2027-01-05T18:00:00' });
    assert.doesNotMatch(old.coachSuggestion(BANK, '4×3-6').hint || '', /Nach dem Deload/);
    // direkt nach der Deload-Woche (noch keine Einheit danach)
    const just = loadApp({ plan: PLAN(), history: HIST().slice(0, 4) }, { now: '2026-12-07T18:00:00' });
    just.deloadActive = () => false;
    assert.equal(just.coachSuggestion(BANK, '4×3-6').weight, 105);
  });

  test('F3 Plateau-Hinweis: ab > 12 Wdh über Wdh/Gewicht, Text nennt das Prüffenster', () => {
    const SH = 'Seitheben (Kabel)';
    const mk = (reps) => loadApp({ plan: [{ id: 'u', type: 'gym', name: 'U', ex: [{ n: SH, s: '2×10-15' }, { n: BANK, s: '4×3-6' }] }],
      history: reps.map((r, i) => S(['2026-11-23', '2026-11-30', '2026-12-07', '2026-12-14'][i], [...set(SH, 20, r, 8, 2), ...set(BANK, 100, 5, 8, 4)])) },
      { now: '2026-12-16T18:00:00' });
    const up = mk([12, 12, 13, 14]);
    assert.doesNotMatch(up.coachSuggestion(SH, '2×10-15').hint, /⚠️/);
    assert.notEqual(up.liftTrend(SH).trend, 'plateau', 'Kraft-Karte: kein Plateau');
    const flat = mk([12, 12, 12, 12]);
    assert.match(flat.coachSuggestion(SH, '2×10-15').hint, /⚠️ Seit 3 Sessions weder mehr Wdh noch mehr Gewicht/);
    const bank = flat.coachSuggestion(BANK, '4×3-6').hint;
    assert.match(bank, /⚠️ E1RM seit 3 Sessions flach/);
    assert.doesNotMatch(bank, /seit \d{2,} Sessions/);
  });

  test('F4 Rotation: nach einer Abweichung kommt die am längsten nicht trainierte Einheit', () => {
    const plan = [
      { id: 'ua', type: 'gym', name: 'Upper A', ex: [{ n: BANK, s: '4×3-6' }] },
      { id: 'lo', type: 'gym', name: 'Lower', ex: [{ n: KB, s: '4×3-6' }] },
      { id: 'ar', type: 'gym', name: 'Arme', optional: true, ex: [{ n: 'Bizeps Curl (LH)', s: '3×8-10' }] },
      { id: 'ub', type: 'gym', name: 'Upper B', ex: [{ n: 'Schrägbank Bankdrücken (LH)', s: '4×3-6' }] }];
    const h = (d, name, ex) => S(d, set(ex, 100, 5, 8, 4), { dayName: name });
    // Do Upper A, Mo Lower, Mi Upper B → als Nächstes Upper A (nicht wieder Lower/Upper B)
    const c = loadApp({ plan, history: [h('2026-12-10', 'Upper A', BANK), h('2026-12-14', 'Lower', KB), h('2026-12-16', 'Upper B', 'Schrägbank Bankdrücken (LH)')] }, { now: '2026-12-16T18:00:00' });
    assert.equal(c.nextRotationUnit().name, 'Upper A');
    // Abweichung: nach Upper A direkt Upper B → als Nächstes Lower (am längsten her), nicht Upper A erneut
    const d = loadApp({ plan, history: [h('2026-12-07', 'Lower', KB), h('2026-12-09', 'Upper A', BANK), h('2026-12-11', 'Upper B', 'Schrägbank Bankdrücken (LH)'), h('2026-12-14', 'Upper A', BANK)] }, { now: '2026-12-14T18:00:00' });
    assert.equal(d.nextRotationUnit().name, 'Lower');
    // ohne Historie: erste Pflicht-Einheit
    assert.equal(loadApp({ plan }, { now: '2026-12-14T18:00:00' }).nextRotationUnit().name, 'Upper A');
  });

  test('F5 Kein drittes Mal dieselbe Gruppe pro Woche, wenn das Mindestziel erreicht ist', () => {
    const plan = [
      { id: 'up', type: 'gym', name: 'Upper', ex: [{ n: BANK, s: '4×3-6' }, { n: 'Klimmzüge', s: '4×5-8' }, { n: 'Rudern (LH Untergriff)', s: '3×5-8' }] },
      { id: 'lo', type: 'gym', name: 'Lower', ex: [{ n: KB, s: '4×3-6' }, { n: 'Beinpresse', s: '3×6-10' }, { n: 'Beinbeuger (Maschine liegend)', s: '3×10-15' }] }];
    const up = (d) => S(d, [...set(BANK, 100, 5, 8, 4), ...set('Klimmzüge', 0, 8, 8, 4), ...set('Rudern (LH Untergriff)', 80, 6, 8, 3)], { dayName: 'Upper' });
    const lo = (d) => S(d, [...set(KB, 150, 5, 8, 4), ...set('Beinpresse', 200, 8, 8, 3), ...set('Beinbeuger (Maschine liegend)', 40, 12, 8, 3)], { dayName: 'Lower' });
    // Mo Lower, Di Upper, Do Lower, Fr Upper → So: Beine/Oberkörper je 2× → kein Gym mehr (Ziel 3–4)
    const c = loadApp({ plan, history: [lo('2026-12-14'), up('2026-12-15'), lo('2026-12-17'), up('2026-12-18')] }, { now: '2026-12-20T09:00:00' });
    const r = c.flexSuggestion();
    assert.notEqual(r.main.kind, 'unit', JSON.stringify(r.main.label));
    // Mindestziel noch nicht erreicht → dritte Einheit erlaubt
    const d = loadApp({ plan, schedule: { appointments: [], weekGoal: { min: 5, max: 6 } }, history: [lo('2026-12-14'), up('2026-12-15'), lo('2026-12-17'), up('2026-12-18')] }, { now: '2026-12-20T09:00:00' });
    assert.equal(d.flexSuggestion().main.kind, 'unit');
  });
}
