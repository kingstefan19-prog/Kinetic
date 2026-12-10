// feat/week-forecast – Wochenleiste plant die restlichen Tage (synthetische Daten)
export const title = 'Wochen-Vorschau · restliche Tage aus Rotation und Erholung';

const plain = (x) => JSON.parse(JSON.stringify(x));

export default function ({ test, assert, loadApp }) {
  const P = () => plain(loadApp({}).plan3plus1());
  const sess = (plan, iso, id) => {
    const d = plan.find((x) => x.id === id);
    return { ts: Date.parse(iso), dayName: d.name, durationMs: 3e6, volume: 0,
      sets: d.ex.filter((e) => !e.timed).flatMap((e) => Array.from({ length: parseInt(e.s, 10) }, () => ({ ex: e.n, w: 60, r: 8, rpe: 8 }))) };
  };
  const APPTS = [{ id: 'tr', name: 'Fußballtraining', activity: 'soccer', weekdays: [2, 4], time: '19:00' },
    { id: 'sp', name: 'Spiel', activity: 'match', weekdays: [6], time: '15:00' }];
  // Woche Mo 7.12. – So 13.12.2026, Mo Upper B und Do Upper A erledigt, jetzt Do 17:28
  const winter = () => {
    const plan = P();
    return loadApp({ plan, schedule: { appointments: plain(APPTS), offPeriods: [{ from: '2026-12-01' }] },
      history: [sess(plan, '2026-12-07T17:00:00', 'sat'), sess(plan, '2026-12-10T16:00:00', 'mon')] }, { now: '2026-12-10T17:28:00' });
  };

  test('Winterpause: Fr–So werden geplant; Wochenziel erreicht, keine Gruppe an zwei Folgetagen', () => {
    const c = winter();
    c.flexSuggestion();                                   // Standardwerte einmal auffüllen
    const before = JSON.stringify(c.AppState);
    const f = plain(c.weekForecast());
    assert.deepEqual(Object.keys(f), ['2026-12-11', '2026-12-12', '2026-12-13'], 'nur kommende Tage');
    assert.equal(f['2026-12-11'].label, 'Lower', 'nächste Einheit der Rotation');
    const units = Object.values(f).filter((x) => x.kind === 'unit').length;
    const goal = c.effectiveWeekGoal();
    assert.ok(2 + units >= goal.min && 2 + units <= goal.max, `Gym-Einheiten ${2 + units}`);
    // keine Bein-Einheit direkt nach einer Bein-Einheit (Fr Lower → Sa kein Lower)
    assert.notEqual(f['2026-12-12'].label, 'Lower');
    assert.equal(JSON.stringify(c.AppState), before, 'Vorschau speichert nichts');
    assert.equal(c.flexEvents().filter((e) => e.forecast).length, 0, 'keine geplanten Ereignisse im echten Log');
  });

  test('Wochenleiste und Tagesblatt zeigen die geplanten Tage', () => {
    const c = winter();
    c.renderWeekStrip();
    const h = c.document.getElementById('weekStrip').innerHTML;
    assert.match(h, /title="Geplant: Lower"[^>]*data-day="2026-12-11"/);
    const fr = h.match(/<button[^>]*data-day="2026-12-11"[\s\S]*?<\/button>/)[0];
    assert.match(fr, /class="plan">●<\/span>/);
    assert.match(h, /●<\/span> geplant · <span class="plan">○<\/span> Intervalle – aus Rotation und Erholung, passt sich jeden Tag an/);
    c.openDaySheet('2026-12-11');
    assert.match(c.document.getElementById('appDialog').innerHTML, /<div class="ds-h">Geplant<\/div>.*<b>Lower<\/b>/s);
  });

  test('In der Saison: kein Bein-Fokus an Tagen mit Fußball (Beine Stufe ≥ 2)', () => {
    const plan = P();
    const c = loadApp({ plan, schedule: { appointments: plain(APPTS) }, history: [sess(plan, '2026-12-07T17:00:00', 'mon')] }, { now: '2026-12-07T20:00:00' });
    const f = plain(c.weekForecast());
    for (const d of ['2026-12-09', '2026-12-11', '2026-12-13']) {
      assert.ok(!(f[d] && f[d].kind === 'unit' && /Lower/.test(f[d].label) && !/leicht/.test(f[d].label)), d + ': ' + JSON.stringify(f[d]));
    }
    assert.equal(f['2026-12-13'].kind, 'appointment', 'Spieltag');
  });
}
