// fix/no-rdl – Kein Rumänisches Kreuzheben: Vorlagen, Generator, gespeicherter Plan,
// Ersatz- und Variantenvorschläge. Synthetische Daten.
export const title = 'Kein RDL · Ausschlussliste, Entfernen und Sätze umlegen';

const plain = (x) => JSON.parse(JSON.stringify(x));
const RDL = 'Rumänisches Kreuzheben (LH)';
const isRdl = (n) => /rumän|romanian|\brdl\b/i.test(n);
const allNames = (plan) => plan.flatMap((d) => (d.ex || []).map((e) => e.n));

export default function ({ test, assert, loadApp }) {
  const NOW = { now: '2026-12-10T08:00:00' };

  test('Vorlagen ohne RDL; Sätze nach der Regel "Entfernen und verteilen" auf den Beinbeuger', () => {
    const c = loadApp({}, NOW);
    for (const f of ['defaultPlan', 'plan3plus1']) assert.ok(!allNames(c[f]()).some(isRdl), f);
    const lower = c.plan3plus1().find((d) => d.id === 'wed');
    assert.equal(lower.ex.find((e) => e.n === 'Beinbeuger (Maschine liegend)').s, '4×10-12');
    assert.equal(lower.ex.find((e) => /Nordic/.test(e.n)).s, '2×4-6', 'Nordic unverändert (nie Ziel)');
    const legsA = c.defaultPlan().find((d) => d.name === 'Legs A');
    assert.equal(legsA.ex.find((e) => e.n === 'Beinbeuger (Maschine liegend)').s, '5×10–12');
    // Hamstrings weiter über MEV (4 direkte Sätze/Woche)
    const hams = c.plan3plus1().filter((d) => d.type === 'gym' && !d.optional).flatMap((d) => d.ex)
      .reduce((a, e) => a + (c.musclesFor(e.n).some((m) => m.m === 'hams' && m.w === 1) ? parseInt(e.s, 10) : 0), 0);
    assert.ok(hams >= c.VOLUME_LM.hams.mev, 'hams ' + hams);
  });

  test('Plan-Generator: kein RDL in keinem Split und keiner Ausstattung', () => {
    const c = loadApp({}, NOW);
    for (const split of ['auto', 'fullbody', 'upperlower', 'ppl', 'brosplit']) {
      for (const equipment of ['fullgym', 'home', 'bw']) {
        for (const gymDays of [2, 3, 4, 5, 6]) {
          const p = c.buildOnboardingPlan({ split, equipment, gymDays, goal: 'recomp', level: 'intermediate' });
          c.applyExclusions(p);
          assert.ok(!allNames(p).some(isRdl), `${split}/${equipment}/${gymDays}`);
        }
      }
    }
  });

  test('Gespeicherter Plan mit RDL: beim Laden entfernt, Beinbeuger +2; Historie und PRs bleiben', () => {
    const c0 = loadApp({}, NOW);
    const plan = plain(c0.plan3plus1());
    const wed = plan.find((d) => d.id === 'wed');
    wed.ex.splice(1, 0, { n: RDL, s: '3×8-10', note: 'RIR 2-3' });
    wed.ex.find((e) => e.n === 'Beinbeuger (Maschine liegend)').s = '2×10-12';
    const hist = [{ ts: Date.parse('2026-12-01T17:00:00'), dayName: 'Lower', durationMs: 3e6, volume: 0,
      sets: [{ ex: RDL, w: 100, r: 8, rpe: 8 }, { ex: 'Kniebeuge (LH)', w: 120, r: 5, rpe: 8 }] }];
    const c = loadApp({ plan, history: hist }, NOW);
    const lw = c.AppState.plan.find((d) => d.id === 'wed');
    assert.ok(!allNames(c.AppState.plan).some(isRdl));
    assert.equal(lw.ex.find((e) => e.n === 'Beinbeuger (Maschine liegend)').s, '4×10-12');
    assert.match(lw.ex.find((e) => e.n === 'Beinbeuger (Maschine liegend)').note, /\+2 aus RDL/);
    assert.ok(!c.DB.get('plan', []).flatMap((d) => (d.ex || []).map((e) => e.n)).some(isRdl), 'gespeichert');
    assert.equal(c.AppState.history[0].sets[0].ex, RDL, 'Historie unverändert');
    assert.ok(c.AppState.prs[RDL] > 0, 'PR bleibt');
    // Import eines alten Backups mit RDL im Plan
    c.applyBackupState({ version: 2, plan: plain(plan), history: hist });
    assert.ok(!allNames(c.AppState.plan).some(isRdl), 'Import');
  });

  test('Keine Vorschläge mit RDL: Ersatz, Überspringen, Varianten ↑/↓, Auswahlliste', () => {
    const c = loadApp({ plan: plain(loadApp({}).plan3plus1()) }, NOW);
    for (const ex of ['Beinbeuger (Maschine liegend)', 'Beinbeuger (Maschine sitzend)', 'Nordic Curl (Beinbizeps)', 'Hyperextension 45° (Hamstring-Fokus)']) {
      assert.ok(!c.familyAlternatives(ex, []).some((a) => isRdl(a.n)), ex);
    }
    c.startWorkout('wed');
    const s = c.AppState.activeSession;
    const i = s.exercises.findIndex((e) => e.n === 'Beinbeuger (Maschine liegend)');
    assert.ok(!c.replacementSuggestions(s, i).some((a) => isRdl(a.n)));
    assert.ok(!c.sessionAlternatives(s, i).some((a) => isRdl(a.n)));
    s.currentIdx = i;
    for (let k = 0; k < 4; k++) { c.changeVariantBy(+1); assert.ok(!isRdl(s.exercises[s.currentIdx].n), 'Schwerer ' + k); }
    c.renderWorkout();
    assert.doesNotMatch(c.document.getElementById('workoutContent').innerHTML, /<option[^>]*>L\d · Rumänisches/);
  });

  test('Ausschlussliste ist pro Nutzer: mit excludedEx [] bleibt RDL erlaubt', () => {
    const c = loadApp({ user: { excludedEx: [] } }, NOW);
    assert.equal(c.isExcludedEx(RDL), false);
    assert.ok(c.familyAlternatives('Beinbeuger (Maschine liegend)', []).some((a) => a.n === RDL));
    const d = loadApp({}, NOW);
    assert.equal(d.isExcludedEx(RDL), true, 'Standard: RDL ausgeschlossen');
    assert.equal(d.isExcludedEx('Rumänisches KH (KH)'), true);
    assert.equal(d.isExcludedEx('Beinbeuger (Maschine liegend)'), false);
  });
}
