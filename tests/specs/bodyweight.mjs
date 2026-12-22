// fix/bodyweight – Körpergewicht im Zusatz-Feld, Nordic Curl, stimmige Vorgaben (synthetische Daten)
export const title = 'Körpergewicht & stimmige Vorgaben';

const plain = (x) => JSON.parse(JSON.stringify(x));
const NOW = '2026-12-22T18:00:00';
const S = (iso, ex, rows, extra = {}) => ({ ts: Date.parse(iso), dayName: 'Test', durationMs: 3e6, volume: 0,
  sets: rows.map(([w, r, rpe, add]) => Object.assign({ ex, w, r, rpe }, add == null ? {} : { add })), ...extra });
const KZ = 'Klimmzüge', NC = 'Nordic Curl (Beinbizeps)', CU = 'Bizeps Curl (Kabel)', BD = 'Bankdrücken (LH)';

export default function ({ test, assert, loadApp }) {
  const run = (ctx, n, s, sets, coach = {}) => {
    ctx.AppState.activeSession = { dayId: 'mon', dayName: 'Test', startTs: ctx.Date.now() - 1e6, currentIdx: 0, restEndTs: 0,
      exercises: [{ n, s, isTimed: false, done: false, coach: { hint: '', ...coach }, sets: sets.map((x) => ({ w: '', add: '', r: '', rpe: '', done: false, ...x })) }] };
    return ctx.AppState.activeSession.exercises[0];
  };
  const html = (ctx) => { ctx.renderWorkout(); return ctx.document.getElementById('workoutContent').innerHTML; };

  test('Zusatz ≈ Körpergewicht heißt "ohne Zusatz"; echter Zusatz bleibt', () => {
    const c = loadApp({});
    const t = [[0, 0], [2.5, 2.5], [40, 40], [84, 84], [88, 88], [94, 0], [99, 0], [101, 0], [105, 5], [120, 120]];
    for (const [add, want] of t) {
      assert.equal(c.normAddKg(add, 100), want, `${add}`);
      assert.equal(c.normAddKg(c.normAddKg(add, 100), 100), want, `${add} zweimal`);
    }
    assert.equal(c.normAddKg(100, 0), 100, 'ohne bekanntes Körpergewicht unverändert');
  });

  test('Klimmzüge: 100 im Zusatz-Feld, RIR 1 → Last bleibt Körpergewicht, nur die Wdh sinken', () => {
    const c = loadApp({ user: { weight: 100 }, history: [S('2026-12-15T17:00:00', KZ, [[100, 7, 8, 0]])] }, { now: NOW });
    const cur = run(c, KZ, '4×5-8', [{ add: '100', r: '8', rpe: '9' }, { add: '100', r: '8' }, { add: '100', r: '8' }]);
    assert.equal(c.toggleSetDone(0), 'done');
    assert.deepEqual(plain(cur.sets.map((x) => [x.add, x.r])), [['0', '8'], ['0', '7'], ['0', '7']]);
    assert.match(c.AppState.activeSession.lastAdjust.msg, /8 → 7 Wdh/);
    c.finishWorkout();
    assert.deepEqual(plain(c.AppState.history.at(-1).sets.map((x) => [x.w, x.add])), [[100, 0], [100, 0], [100, 0]].slice(0, c.AppState.history.at(-1).sets.length));
    const d = loadApp({ user: { weight: 100 } }, { now: NOW });
    const up = run(d, KZ, '4×5-8', [{ add: '0', r: '6', rpe: '5' }, { add: '0', r: '6' }]);
    d.toggleSetDone(0);
    assert.equal(up.sets[1].add, '0', 'zu leicht: kein Zusatzgewicht mitten im Training');
    assert.ok(+up.sets[1].r > 6);
  });

  test('Falsche Log-Einträge werden beim Laden und beim Import repariert (Satz, Volumen, PR)', () => {
    const hist = () => [S('2026-12-10T17:00:00', KZ, [[200, 6, 7, 100], [100, 6, 7, 0], [105, 5, 8, 5]], { volume: 2325 })];
    const c = loadApp({ user: { weight: 100 }, history: hist() }, { now: NOW });
    assert.deepEqual(plain(c.AppState.history[0].sets.map((x) => [x.w, x.add])), [[100, 0], [100, 0], [105, 5]]);
    assert.equal(c.AppState.history[0].volume, 100 * 6 + 100 * 6 + 105 * 5);
    assert.ok(c.AppState.prs[KZ] < 135, `PR ${c.AppState.prs[KZ]}`);
    assert.equal(c.coachSuggestion(KZ, '4×5-8').add <= 7.5, true);
    const d = loadApp({}, { now: NOW });
    d.applyBackupState({ user: { weight: 100 }, history: hist() });
    assert.equal(d.AppState.history[0].sets[0].w, 100);
  });

  test('Nordic Curl: kein kg-Feld, kein −10 % im Deload, Anpassung nur über Wdh', () => {
    const history = [S('2026-12-15T17:00:00', NC, [[100, 6, 8], [100, 6, 8]])];
    const c = loadApp({ user: { weight: 100 }, history }, { now: NOW });
    const cur = run(c, NC, '2×4-8', [{ w: '100', r: '7', rpe: '10' }, { w: '100', r: '7' }], c.coachSuggestion(NC, '2×4-8'));
    c.toggleSetDone(0);
    assert.equal(cur.sets[1].w, '100');
    assert.equal(cur.sets[1].r, '5');
    const h = html(c);
    assert.doesNotMatch(h, /data-set-field="w"/);
    assert.match(h, /Coach: Körpergewicht × 7/);
    const d = loadApp({ user: { weight: 100 }, history }, { now: NOW, db: { deloadUntil: Date.parse(NOW) + 864e5 } });
    assert.deepEqual(plain([d.coachSuggestion(NC, '2×4-8').weight, d.coachSuggestion(NC, '2×4-8').reps]), [100, 4]);
  });

  test('Abhaken ohne Gewicht, Wdh oder Sekunden fragt nach, statt den Satz still zu verlieren', () => {
    const c = loadApp({ user: { weight: 100 } }, { now: NOW });
    run(c, BD, '3×6-8', [{ w: '', r: '8' }, { w: '100', r: '' }]);
    assert.equal(c.toggleSetDone(0), 'ask');
    assert.match(html(c), /Gewicht fehlt/);
    assert.equal(c.toggleSetDone(1), 'ask');
    assert.match(html(c), /Wdh fehlen/);
    const cur = run(c, 'Copenhagen Adduction', '2×20-30s', [{ secs: '' }]);
    cur.isTimed = true;
    assert.equal(c.toggleSetDone(0), 'ask');
    run(c, KZ, '3×6-8', [{ add: '250', r: '8' }]);
    assert.equal(c.toggleSetDone(0), 'ask', '250 kg Zusatz ist ein Tippfehler');
  });

  test('Großer Geräteschritt: −7 % senkt wirklich, Deload nennt keine falschen Prozente', () => {
    const equipSteps = { [CU]: 5 };
    const c = loadApp({ equipSteps, history: [S('2026-12-08T17:00:00', CU, [[25, 8, 9], [25, 7, 9]]), S('2026-12-15T17:00:00', CU, [[25, 8, 9], [25, 7, 9]])] }, { now: NOW });
    const r = c.coachSuggestion(CU, '2×10-12');
    assert.equal(r.weight, 20);
    assert.match(r.hint, /−20% Deload/);
    const d = loadApp({ equipSteps, history: [S('2026-12-15T17:00:00', CU, [[20, 12, 8]])] }, { now: NOW, db: { deloadUntil: Date.parse(NOW) + 864e5 } });
    assert.match(d.coachSuggestion(CU, '2×10-12').hint, /Gewicht bleibt bei 20 kg/);
  });

  test('Nach RIR 0 nicht die Obergrenze fordern: 12 Wdh am Limit → 11, nicht 15', () => {
    const c = loadApp({ history: [S('2026-12-15T17:00:00', 'Beinstrecker', [[40, 12, 10], [40, 12, 10]])] }, { now: NOW });
    assert.equal(c.coachSuggestion('Beinstrecker', '2×10-15').reps, 11);
  });

  test('Wdh am unteren Rand und zu schwer → weniger Gewicht statt 1 Wdh', () => {
    const c = loadApp({ equipSteps: { [BD]: 5 } }, { now: NOW });
    const cur = run(c, BD, '4×3-6', [{ w: '95', r: '3', rpe: '10' }, { w: '95', r: '3' }], { weight: 95, reps: 3 });
    c.toggleSetDone(0);
    assert.deepEqual(plain([cur.sets[1].w, cur.sets[1].r]), ['90', '3']);
  });

  test('Tag mit RIR +1: Vorschlag ohne Steigerung bzw. 1 Wdh weniger, nie unter die Untergrenze', () => {
    const c = loadApp({ history: [S('2026-12-15T17:00:00', BD, [[100, 6, 8]])] }, { now: NOW });
    const rng = '3×5-8';
    assert.deepEqual(plain([c.reserveAdjusted(BD, rng, { weight: 100, reps: 7, hint: 'x' }, 1)].map((x) => [x.weight, x.reps])), [[100, 6]]);
    assert.deepEqual(plain([c.reserveAdjusted(BD, rng, { weight: 102.5, reps: 5, hint: 'x' }, 1)].map((x) => [x.weight, x.reps])), [[100, 5]], 'letztes Mal 6 Wdh → 5');
    const top = loadApp({ history: [S('2026-12-15T17:00:00', BD, [[100, 8, 8], [100, 8, 8]])] }, { now: NOW });
    const t8 = top.reserveAdjusted(BD, rng, top.coachSuggestion(BD, rng), 1);
    assert.deepEqual([t8.weight, t8.reps], [100, 7], 'verdiente Steigerung vertagt, nicht 100 × 5');
    const SK = 'Schrägbankdrücken (KH)', kh = loadApp({ history: [S('2026-12-15T17:00:00', SK, [[42.5, 10, 8], [42.5, 10, 8]])] }, { now: NOW });
    assert.equal(kh.reserveAdjusted(SK, '3×6-10', kh.coachSuggestion(SK, '3×6-10'), 1).weight, 42);
    assert.equal(c.reserveAdjusted(BD, rng, { weight: 100, reps: 7, hint: 'x' }, 0).reps, 7);
  });

  test('Ziel-RIR als Spanne (3–4 statt 3.5) und passend markiert', () => {
    const c = loadApp({}, { now: NOW });
    assert.equal(c.rirSpan(3.5), '3–4');
    assert.equal(c.rirSpan(2), '2');
    const cur = run(c, KZ, '3×6-8', [{ r: '8' }]);
    c.targetRIR = () => 2.5;
    assert.equal((c.rpeQuickHtml(cur, 0).match(/>Ziel<\/span>/g) || []).length, 2);
  });

  test('Nach dem Deload: Klimmzüge zurück auf Zusatz und Wdh von davor; Hinweis heißt nicht "Deload heute"', () => {
    const c = loadApp({ user: { weight: 100 }, history: [S('2026-12-08T17:00:00', KZ, [[110, 7, 8, 10]]), S('2026-12-15T17:00:00', KZ, [[108.75, 5, 6, 8.75]], { deload: true })] }, { now: NOW });
    const r = c.coachSuggestion(KZ, '4×5-8');
    assert.deepEqual(plain([r.add, r.reps]), [10, 6]);
    run(c, KZ, '4×5-8', [{ add: '10', r: '6' }], r);
    assert.doesNotMatch(html(c), /Deload heute/);
  });

  test('Eingaben: Profil ignoriert Tippfehler, Gewicht nur ein Eintrag pro Tag', () => {
    const c = loadApp({ user: { weight: 100, height: 180 } }, { now: NOW });
    c.document.getElementById('profWeight').value = '1067';
    c.saveProfile();
    assert.equal(c.AppState.user.weight, 100);
    for (const v of ['99.5', '99']) { c.document.getElementById('newWeightInput').value = v; c.logWeight(); }
    assert.deepEqual(plain(c.AppState.weightLog.map((x) => x.w)), [99]);
  });

  test('Jahresrückblick: alte und neue Übungsnamen zusammen, Deload zählt nicht als Kraftverlust', () => {
    const c = loadApp({ history: [S('2026-01-10T17:00:00', 'Kniebeuge', [[100, 5, 8], [100, 5, 8], [100, 5, 8]]),
      S('2026-05-10T17:00:00', 'Kniebeuge (LH)', [[130, 5, 8], [130, 5, 8]]), S('2026-05-12T17:00:00', BD, [[80, 8, 8], [80, 8, 8], [80, 8, 8], [80, 8, 8]]),
      S('2026-12-10T17:00:00', 'Kniebeuge (LH)', [[80, 5, 5]], { deload: true })] }, { now: NOW });
    const r = plain(c.yearReview(2026));
    assert.equal(r.topEx, 'Kniebeuge (LH)');
    assert.equal(r.exSets['Kniebeuge (LH)'], 6);
    assert.equal(r.exBest['Kniebeuge (LH)'].lastM, 4, 'Dezember war nur Deload');
  });

  test('Echte schwere Zusatzlast bleibt; Korrektur im Log wird nicht wieder überschrieben', () => {
    const c = loadApp({ user: { weight: 80 }, history: [S('2026-12-15T17:00:00', 'Dips (Brust)', [[150, 5, 8, 70]])] }, { now: NOW });
    assert.deepEqual(plain([c.AppState.history[0].sets[0].w, c.AppState.history[0].sets[0].add]), [150, 70]);
    assert.equal(c.logUpdateSet(0, 0, { add: '82', r: '3', rpe: '8' }), true);
    c.healBodyweightHistory(c.AppState.history);
    assert.equal(c.AppState.history[0].sets[0].add, 82);
    const d = loadApp({ user: { weight: 100 }, history: [S('2026-12-15T17:00:00', KZ, [[200, 5, 8, 100]])] }, { now: NOW });
    assert.equal(d.DB.get('bwHealLog', [])[0].add, 100, 'alter Wert aufgehoben');
  });

  test('Übungen ohne Gewicht (Hanging Knee Raise) lassen sich abhaken, speichern und steigern', () => {
    const HK = 'Hanging Knee Raise', c = loadApp({}, { now: NOW });
    run(c, HK, '3×8-15', [{ r: '12', rpe: '8' }]);
    assert.equal(c.toggleSetDone(0), 'done');
    c.finishWorkout();
    assert.deepEqual(plain([c.AppState.history[0].sets[0].w, c.AppState.history[0].sets[0].r]), [0, 12]);
    const r = c.coachSuggestion(HK, '3×8-15');
    assert.deepEqual(plain([r.weight, r.reps]), [null, 13]);
    c.renderLog();
    assert.match(c.document.getElementById('logList').innerHTML, /ohne Gewicht × 12/);
  });

  test('RIR +1 nach dem Deload: Klimmzüge zurück auf Zusatz von davor; gilt auch bei Geräteschritt und Tausch', () => {
    const c = loadApp({ user: { weight: 100 }, history: [S('2026-12-08T17:00:00', KZ, [[110, 7, 8, 10]]), S('2026-12-15T17:00:00', KZ, [[108.75, 5, 6, 8.75]], { deload: true })] }, { now: NOW });
    assert.equal(c.reserveAdjusted(KZ, '4×5-8', c.coachSuggestion(KZ, '4×5-8'), 1).add, 10);
    const d = loadApp({ history: [S('2026-12-15T17:00:00', BD, [[100, 8, 8], [100, 8, 8]])] }, { now: NOW });
    run(d, BD, '3×5-8', [{ w: '100', r: '7' }]);
    d.AppState.activeSession.rirBonus = 1;
    assert.equal(d.sessionSuggestion(BD, '3×5-8').weight, 100);
  });

  test('Nordic Curl: Anpassung auch beim ersten Mal, nach RIR 0 weniger, im Deload kein "Mehr Wiederholungen"', () => {
    const c = loadApp({ user: { weight: 100 } }, { now: NOW });
    const cur = run(c, NC, '2×4-8', [{ r: '7', rpe: '10' }, { r: '7' }]);
    c.toggleSetDone(0);
    assert.equal(cur.sets[1].r, '5');
    const d = loadApp({ user: { weight: 100 }, history: [S('2026-12-15T17:00:00', NC, [[100, 6, 10], [100, 6, 10]])] }, { now: NOW });
    assert.equal(d.coachSuggestion(NC, '2×4-8').reps, 5);
    const e = loadApp({ user: { weight: 100 }, history: [S('2026-12-15T17:00:00', NC, [[100, 6, 8], [100, 3, 8]])] }, { now: NOW, db: { deloadUntil: Date.parse(NOW) + 864e5 } });
    run(e, NC, '2×4-8', [{ r: '4' }], e.coachSuggestion(NC, '2×4-8'));
    assert.doesNotMatch(html(e), /Mehr Wiederholungen/);
  });
}
