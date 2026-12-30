// feat/equip-max – Gewichtsstapel am eigenen Gerät zu Ende (synthetische Daten)
export const title = 'Maximum am Gerät';

const NOW = '2026-12-22T18:00:00', PD = 'Pec Deck / Maschinen-Flys', RNG = '2×10-15';
const S = (iso, rows, extra = {}) => ({ ts: Date.parse(iso), dayName: 'Test', durationMs: 3e6, volume: 0,
  sets: rows.map(([w, r, rpe]) => ({ ex: PD, w, r, rpe })), ...extra });
const D = '2026-12-19T17:00:00';

export default function ({ test, assert, loadApp }) {
  const mk = (rows, max = 60, extra = {}) => loadApp({ equipSteps: { [PD]: 5 }, equipMax: max ? { [PD]: max } : {}, history: [S(D, rows)], ...extra }, { now: NOW });
  const sug = (c) => { const r = c.coachSuggestion(PD, RNG); return [r.weight, r.reps]; };
  const run = (c, sets) => {
    c.AppState.activeSession = { dayId: 'mon', dayName: 'Test', startTs: c.Date.now() - 1e6, currentIdx: 0, restEndTs: 0,
      exercises: [{ n: PD, s: RNG, isTimed: false, done: false, coach: { hint: 'x', weight: +sets[0].w, reps: 12 }, sets: sets.map((x) => ({ add: '', rpe: '', done: false, ...x })) }] };
    return c.AppState.activeSession.exercises[0];
  };

  test('Bis zum Maximum normal steigern, der letzte Schritt darf kleiner sein', () => {
    assert.deepEqual(sug(mk([[55, 15, 8], [55, 15, 8]])), [60, 10]);
    const c = mk([[57.5, 15, 8], [57.5, 15, 8]]);
    assert.deepEqual(sug(c), [60, 10]);
    assert.match(c.coachSuggestion(PD, RNG).hint, /\+2,5 kg/);
    assert.deepEqual(sug(mk([[60, 15, 8], [60, 15, 8]], 0)), [65, 10], 'ohne Maximum unverändert');
  });

  test('Am Maximum: Wdh bis 20, dann langsamer oder Variante – nie mehr Gewicht', () => {
    const c = mk([[60, 15, 8], [60, 15, 8]]);
    assert.deepEqual(sug(c), [60, 16]);
    assert.match(c.coachSuggestion(PD, RNG).hint, /Gerät am Maximum \(60 kg\)/);
    assert.deepEqual(sug(mk([[60, 19, 6], [60, 19, 6]])), [60, 20]);
    const top = mk([[60, 20, 8], [60, 20, 8]]);
    assert.equal(top.coachSuggestion(PD, RNG).weight, 60);
    assert.match(top.coachSuggestion(PD, RNG).hint, /3–4 Sek\. ablassen/);
    // 2x RIR 3+ (Regel 2.5) steigert am Maximum ebenfalls nicht
    const e = mk([], 60, { history: [S('2026-12-12T17:00:00', [[60, 12, 7]]), S(D, [[60, 12, 7]])] });
    assert.deepEqual(sug(e), [60, 13]);
    assert.doesNotMatch(e.coachSuggestion(PD, RNG).hint, /\+5 kg/);
    // nach hartem Satz 1 Wdh weniger, nicht zurück auf 15
    assert.deepEqual(sug(mk([[60, 18, 10], [60, 18, 10]])), [60, 17]);
  });

  test('Deload und schlechter Schlaf senken auch am Maximum', () => {
    const d = loadApp({ equipSteps: { [PD]: 5 }, equipMax: { [PD]: 60 }, history: [S(D, [[60, 15, 8]])] }, { now: NOW, db: { deloadUntil: Date.parse(NOW) + 864e5 } });
    assert.equal(d.coachSuggestion(PD, RNG).weight, 55);
    assert.equal(mk([[60, 12, 8]], 60, { sleepLog: [{ h: 4, d: '2026-12-22' }] }).coachSuggestion(PD, RNG).weight, 55);
  });

  test('Zweite Deload-Einheit derselben Übung senkt nicht noch einmal', () => {
    const db = { deloadUntil: Date.parse(NOW) + 864e5 };
    const c = loadApp({ equipSteps: { [PD]: 5 }, history: [S('2026-12-12T17:00:00', [[100, 12, 8]]), S(D, [[90, 10, 6]], { deload: true })] }, { now: NOW, db });
    assert.equal(c.coachSuggestion(PD, RNG).weight, 90);
    const KZ = 'Klimmzüge', kz = (iso, add, x) => ({ ts: Date.parse(iso), dayName: 'T', durationMs: 3e6, volume: 0, sets: [{ ex: KZ, w: 100 + add, add, r: 6, rpe: 8 }], ...x });
    const k = loadApp({ user: { weight: 100 }, history: [kz('2026-12-12T17:00:00', 20), kz(D, 17.5, { deload: true })] }, { now: NOW, db });
    assert.equal(k.coachSuggestion(KZ, '4×5-8').add, 17.5);
  });

  test('Im Training: zu leicht am Maximum → mehr Wdh; Gewicht darüber fragt nach', () => {
    const c = mk([[40, 12, 8]], 40, { equipSteps: { [PD]: 1.25 } });
    const cur = run(c, [{ w: '40', r: '12', rpe: '5' }, { w: '40', r: '12' }]);
    c.toggleSetDone(0);
    assert.deepEqual([cur.sets[1].w, +cur.sets[1].r > 12], ['40', true]);
    run(c, [{ w: '45', r: '12' }]);
    assert.equal(c.toggleSetDone(0), 'ask');
    c.renderWorkout();
    const html = c.document.getElementById('workoutContent').innerHTML;
    assert.match(html, /Dein Gerät endet bei 40 kg/);
    assert.match(html, /id="equipMaxInp"[^>]*value="40"/);
  });

  test('equipMax wird exportiert und importiert, alte Backups ohne Feld bleiben importierbar', () => {
    const bk = JSON.parse(JSON.stringify(mk([[60, 12, 8]]).buildBackupObject()));
    const c = loadApp({});
    c.applyBackupState(bk.state);
    assert.equal(c.AppState.equipMax[PD], 60);
    const alt = loadApp({});
    alt.applyBackupState({ history: [] });
    assert.equal(alt.equipMaxOf(PD), 0);
  });
}
