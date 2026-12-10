// feat/season-injury – Winterpause und Verletzungsmodus (synthetische Daten)
import fs from 'node:fs';
import path from 'node:path';

export const title = 'Winterpause · Verletzung';

const plain = (x) => JSON.parse(JSON.stringify(x));
const SCHED = () => ({ appointments: [
  { id: 'tr', name: 'Fußballtraining', activity: 'soccer', weekdays: [2, 4], time: '19:00' },
  { id: 'sp', name: 'Spiel', activity: 'match', weekdays: [6], time: '15:00' },
] });

export default function ({ test, assert, loadApp, REPO_ROOT }) {
  const PLAN = () => plain(loadApp({}).plan3plus1());
  // Woche Mo 7.12. – So 13.12.2026; "jetzt" = Dienstag 8.12. 09:00
  const NOW = '2026-12-08T09:00:00';
  const app = (state = {}, now = NOW) => loadApp({ plan: PLAN(), schedule: SCHED(), ...state }, { now });

  test('W1 Winterpause: Wochenziel 4–5, feste Termine ab dem Umschalten pausiert, vorher zählen sie weiter', () => {
    const c = app();
    assert.equal(c.isOffSeason(), false);
    assert.deepEqual(plain(c.effectiveWeekGoal()), { min: 3, max: 4 });
    const before = c.flexEvents().filter((e) => e.ref.o === '2026-12-06|sp');
    assert.equal(before.length, 1, 'Spiel vom Sonntag zählt');
    c.setSeason('off');
    assert.equal(c.isOffSeason(), true);
    assert.deepEqual(plain(c.effectiveWeekGoal()), { min: 4, max: 5 });
    assert.deepEqual(plain(c.AppState.schedule.offPeriods), [{ from: '2026-12-08' }]);
    assert.equal(c.flexEvents().filter((e) => e.ref.o === '2026-12-06|sp').length, 1, 'Spiel vor der Pause zählt weiter');
    assert.equal(c.appointmentOccurrences(Date.parse('2026-12-08T00:00:00'), 7).length, 0, 'Termine in der Pause pausiert');
    assert.equal(c.flexSuggestion().goal.min, 4);
    c.renderTodayCard();
    assert.match(c.document.getElementById('todayCard').innerHTML, /Ziel 4–5× · Winterpause/);
    c.renderApptSettings();
    const h = c.document.getElementById('apptSettings').innerHTML;
    assert.match(h, /data-season="off"[^>]*><b>Winterpause ✓/);
    assert.match(h, /Feste Termine sind in der Winterpause pausiert/);
  });

  test('W1 Zurück auf Saison: Termine zählen ab heute wieder, die Pause bleibt als Zeitraum', () => {
    const c = app({ schedule: Object.assign(SCHED(), { offPeriods: [{ from: '2026-11-30' }] }) }, '2026-12-17T09:00:00');
    assert.equal(c.isOffSeason(), true);
    c.setSeason('in');
    assert.equal(c.isOffSeason(), false);
    assert.deepEqual(plain(c.AppState.schedule.offPeriods), [{ from: '2026-11-30', to: '2026-12-16' }]);
    const occ = c.appointmentOccurrences(Date.parse('2026-12-14T00:00:00'), 7).map((o) => o.d);
    assert.deepEqual(plain(occ), ['2026-12-18', '2026-12-20'], 'Fr und So ab heute');
    assert.equal(c.flexEvents().filter((e) => e.ref.o && e.ref.o.startsWith('2026-12-09')).length, 0, 'Winter-Termine zählen nicht nachträglich');
    // am selben Tag ein- und wieder ausgeschaltet → kein Zeitraum
    const d = app();
    d.setSeason('off'); d.setSeason('in');
    assert.equal(d.AppState.schedule.offPeriods, undefined);
  });
}
