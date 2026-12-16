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

  // ── W2 Intervalle ──
  const OFF = () => Object.assign(SCHED(), { offPeriods: [{ from: '2026-12-01' }] });
  const sess = (iso, dayName, ex, n = 4) => ({ ts: Date.parse(iso), dayName, durationMs: 3e6, volume: 0,
    sets: ex.flatMap((e) => Array.from({ length: n }, () => ({ ex: e, w: 80, r: 8, rpe: 8 }))) });

  test('W2 Winterpause: nach Oberkörper-Training Intervalle als Zusatz, nie an Bein-Tagen', () => {
    const c = app({ schedule: OFF() });
    const r = c.flexSuggestion();
    assert.equal(r.main.kind, 'unit');
    assert.equal(r.main.label, 'Upper A');
    assert.equal(r.main.condAfter, true);
    assert.match(r.main.reason, /Danach: 20–30 Min Intervalle auf dem Rad .* \(0\/2 diese Woche\)/);
    // gestern Upper A → heute Lower: keine Intervalle dazu
    const l = app({ schedule: OFF(), history: [sess('2026-12-07T17:00:00', 'Upper A', ['Bankdrücken (LH)', 'Klimmzüge'])] });
    const rl = l.flexSuggestion();
    assert.equal(rl.main.label, 'Lower');
    assert.ok(!rl.main.condAfter);
    assert.doesNotMatch(rl.main.reason, /Intervalle/);
    // in der Saison: nichts
    assert.ok(!app().flexSuggestion().main.condAfter);
  });

  test('W2 Pausentag mit frischen Beinen → Intervalle als Hauptempfehlung; nach 2 pro Woche nicht mehr', () => {
    const plan = [{ id: 'up', type: 'gym', name: 'Upper', ex: [{ n: 'Bankdrücken (LH)', s: '4×5-8' }, { n: 'Klimmzüge', s: '4×6-10' }] }];
    const hist = [sess('2026-12-07T17:00:00', 'Upper', ['Bankdrücken (LH)', 'Klimmzüge'], 6)];   // gestern Fokus Druck/Zug
    const c = loadApp({ plan, schedule: OFF(), history: hist }, { now: NOW });
    const r = c.flexSuggestion();
    assert.equal(r.main.kind, 'conditioning');
    assert.match(r.main.reason, /Ausdauer halten/);
    assert.ok(r.alt && (r.alt.kind === 'mobility' || r.alt.kind === 'rest'));
    c.renderTodayCard();
    assert.match(c.document.getElementById('todayCard').innerHTML, /id="condLog" onclick="openDaySheet\(localDayStr\(Date.now\(\)\),'intervals'\)">Intervalle \(Rad\) eintragen/);
    assert.ok(c.openDaySheet('2026-12-08', 'intervals'));
    assert.equal(c._daySheet.key, 'intervals', 'Tagesblatt mit Intervallen vorausgewählt');
    // zwei Einheiten diese Woche (Mo + heute früh) → keine weitere
    const two = loadApp({ plan, schedule: OFF(), history: hist, activityLog: [
      { d: '2026-12-07', activity: 'intervals', minutes: 30, rpe: 8 }, { d: '2026-12-08', activity: 'intervals', ts: Date.parse('2026-12-08T07:00:00'), minutes: 25, rpe: 7 }] }, { now: NOW });
    assert.notEqual(two.flexSuggestion().main.kind, 'conditioning');
  });

  test('W2 Belastung der Intervalle über Dauer × Härte (Referenz 30 Min × 8)', () => {
    const c = app();
    assert.equal(c.refSrpeOf('intervals'), 240);
    assert.equal(c.activityEntryLoad({ activity: 'intervals', minutes: 30, rpe: 8 }).legs, 1);
    assert.equal(c.activityEntryLoad({ activity: 'intervals', minutes: 45, rpe: 9 }).legs, 2);
    assert.equal(c.activityEntryLoad({ activity: 'intervals', minutes: 45, rpe: 9 }).push, 0);
  });

  test('W3 Trainingsstart: 21 Tage vorher Lauf-Steigerung in 3 Stufen, am Tag selbst "Auf Saison umstellen"', () => {
    const notifs = (now, restart) => {
      const c = app({ schedule: Object.assign(SCHED(), { offPeriods: [{ from: '2026-12-01', restart }] }) }, now);
      c.renderSmartNotifs();
      return c.document.getElementById('smartNotifs').innerHTML;
    };
    assert.doesNotMatch(notifs('2026-12-08T09:00:00', '2027-01-15'), /Trainingsstart/, '38 Tage vorher: noch nichts');
    assert.match(notifs('2026-12-25T09:00:00', '2027-01-15'), /Trainingsstart in 21 Tagen: Laufen steigern.*Woche 1 von 3/s);
    assert.match(notifs('2027-01-05T09:00:00', '2027-01-15'), /Trainingsstart in 10 Tagen.*Woche 2 von 3/s);
    assert.match(notifs('2027-01-14T09:00:00', '2027-01-15'), /Trainingsstart in 1 Tag:.*Woche 3 von 3/s);
    const due = notifs('2027-01-15T09:00:00', '2027-01-15');
    assert.match(due, /Trainingsstart erreicht/);
    assert.match(due, /setSeason\('in'\)/);
    // Datum setzen über das Feld
    const c = app({ schedule: OFF() });
    assert.ok(c.setSeasonRestart('2027-01-15'));
    assert.equal(c.daysToRestart(), 38);
    c.renderApptSettings();
    assert.match(c.document.getElementById('apptSettings').innerHTML, /id="seasonRestart"[^>]*value="2027-01-15"/);
    assert.equal(c.setSeasonRestart('15.01.'), false);
    assert.ok(c.flexSchedule().activities.run, 'Aktivität "Laufen" zum Eintragen');
  });

  // ── V Verletzung ──
  test('V1 Verletzung wählen: Feld user.injury, Profil-Bereich, Karte bis "Wieder fit"', () => {
    const c = app();
    assert.equal(c.activeInjury(), null);
    c.renderInjurySettings();
    const p0 = c.document.getElementById('injurySettings').innerHTML;
    for (const k of ['leg_l', 'leg_r', 'arm_l', 'arm_r', 'back']) assert.match(p0, new RegExp('data-injury="' + k + '"'));
    assert.match(p0, /Keine Diagnose/);
    assert.ok(c.setInjury('leg_l'));
    assert.deepEqual(plain(c.AppState.user.injury), { region: 'leg_l', since: '2026-12-08' });
    assert.equal(c.DB.get('user', {}).injury.region, 'leg_l', 'gespeichert');
    assert.match(c.document.getElementById('injurySettings').innerHTML, /<b>Bein links<\/b> seit 0 Tagen · Beinübungen pausiert, gesunde Seite \(rechts\)/);
    c.renderSmartNotifs();
    const n = c.document.getElementById('smartNotifs').innerHTML.split('<details')[0];
    assert.match(n, /Verletzung: Bein links/, 'Karte ganz oben');
    assert.match(n, /Armergometer/);
    assert.match(n, /clearInjury\(\)[^>]*>Wieder fit/);
    // Region wechseln behält das Startdatum; nach 14 Tagen Hinweis auf Freigabe
    const d = app({ user: { injury: { region: 'leg_l', since: '2026-11-20' } } });
    d.setInjury('leg_r');
    assert.equal(d.AppState.user.injury.since, '2026-11-20');
    d.renderSmartNotifs();
    assert.match(d.document.getElementById('smartNotifs').innerHTML, /seit 18 Tagen.*Freigabe mit Arzt\/Physio klären/s);
    assert.ok(c.clearInjury());
    assert.equal(c.AppState.user.injury, undefined);
    assert.equal(c.clearInjury(), false);
    assert.equal(c.setInjury('kopf'), false);
  });

  test('V2 Workout: Bein links → beidbeinig pausiert, gesunde Seite einbeinig; Oberkörper unverändert', () => {
    const c = app({ user: { injury: { region: 'leg_l', since: '2026-12-07' } } });
    c.startWorkout('wed', { fromRec: true });
    const s = c.AppState.activeSession;
    const names = s.exercises.map((e) => e.n);
    assert.deepEqual(plain(names), ['Beinpresse einbeinig (gesunde Seite)', 'Beinstrecker einbeinig (gesunde Seite)', 'Beinbeuger einbeinig (gesunde Seite)']);
    assert.match(s.hints.join(' '), /Verletzung Bein links: Kniebeuge, Nordic Curl, Copenhagen Adduction, Abduktionsmaschine, Wadenheben stehend pausiert/);
    assert.equal(c.musclesFor('Beinstrecker einbeinig (gesunde Seite)')[0].m, 'quads', 'Muskel-Zuordnung greift');
    const plan = c.AppState.plan.find((d) => d.id === 'wed');
    assert.ok(plan.ex.some((e) => e.n === 'Kniebeuge (LH)'), 'Plan selbst bleibt unverändert');
    c.AppState.activeSession = null;
    c.startWorkout('mon', { fromRec: true });
    assert.equal(c.AppState.activeSession.exercises.length, plain(c.AppState.plan.find((d) => d.id === 'mon').ex).length, 'Upper A komplett');
  });

  test('V2 Workout: Arm/Schulter pausiert Druck/Zug; Rücken ersetzt Langhantel durch Geräte', () => {
    const a = app({ user: { injury: { region: 'arm_r', since: '2026-12-07' } } });
    a.startWorkout('wed', { fromRec: true });
    assert.ok(a.AppState.activeSession.exercises.some((e) => e.n === 'Kniebeuge (LH)'), 'Beine normal');
    a.AppState.activeSession = null;
    a.startWorkout('mon', { fromRec: true });
    const up = a.AppState.activeSession;
    assert.ok(!up || up.exercises.every((e) => !a.injuryBlocks(e.n)), 'kein Druck/Zug');
    const b = app({ user: { injury: { region: 'back', since: '2026-12-07' } } });
    b.startWorkout('mon', { fromRec: true });
    const n1 = b.AppState.activeSession.exercises.map((e) => e.n);
    assert.ok(n1.includes('Seilzugrudern (eng)') && !n1.includes('Rudern (LH Untergriff)'), 'Rudern LH → Seilzug');
    assert.ok(n1.includes('Bankdrücken (LH)'), 'liegend: bleibt');
    b.AppState.activeSession = null;
    b.startWorkout('wed', { fromRec: true });
    const n2 = b.AppState.activeSession.exercises.map((e) => e.n);
    assert.ok(!n2.includes('Kniebeuge (LH)') && n2.filter((x) => x === 'Beinpresse').length === 1, 'Kniebeuge raus, Beinpresse nicht doppelt');
  });

  test('V3 Tagesvorschlag: keine Einheit mit Fokus auf der verletzten Region; Ausdauer passend zur Region', () => {
    const leg = app({ user: { injury: { region: 'leg_l', since: '2026-12-07' } } });
    const r = leg.flexSuggestion();
    assert.ok(!(r.candidates || []).some((c) => c.focus.includes('legs')), 'kein Lower');
    assert.equal(r.main.kind, 'unit');
    assert.match(r.main.label, /Upper/);
    assert.match(r.main.reason, /Danach: 20–30 Min Armergometer oder Schwimmen/, 'Ausdauer ohne Beine – auch in der Saison');
    // Bein verletzt, Oberkörper gestern trainiert → Armergometer als Einheit
    const plan = [{ id: 'up', type: 'gym', name: 'Upper', ex: [{ n: 'Bankdrücken (LH)', s: '4×5-8' }, { n: 'Klimmzüge', s: '4×6-10' }] },
      { id: 'lo', type: 'gym', name: 'Lower', ex: [{ n: 'Kniebeuge (LH)', s: '4×5-8' }, { n: 'Beinpresse', s: '3×10-12' }] }];
    const hist = [sess('2026-12-07T17:00:00', 'Upper', ['Bankdrücken (LH)', 'Klimmzüge'], 6)];
    const l2 = loadApp({ plan, schedule: SCHED(), history: hist, user: { injury: { region: 'leg_r', since: '2026-12-01' } } }, { now: NOW });
    const r2 = l2.flexSuggestion();
    assert.equal(r2.main.kind, 'conditioning');
    assert.equal(r2.main.key, 'armcardio');
    assert.equal(r2.main.label, 'Armergometer/Schwimmen');
    assert.equal(l2.activityEntryLoad({ activity: 'armcardio', minutes: 30, rpe: 8 }).legs, 0);
    // Arm verletzt → kein Upper
    const arm = app({ schedule: { appointments: [] }, user: { injury: { region: 'arm_l', since: '2026-12-07' } } });   // ohne Spiel am Wochenende
    const ra = arm.flexSuggestion();
    assert.ok(!(ra.candidates || []).some((c) => c.focus.includes('push') || c.focus.includes('pull')));
    assert.equal(ra.main.label, 'Lower');
    // Manueller Start einer betroffenen Einheit: Hinweis statt Sperre
    const hints = leg.manualStartCheck(leg.AppState.plan.find((d) => d.id === 'wed')).hints.join(' ');
    assert.match(hints, /Verletzung Bein links: betroffene Übungen pausiert, gesunde Seite einbeinig/);
  });

  test('V3 Deload-Stagnation und Präventions-Hinweis pausieren während der Verletzung', () => {
    const days = ['2026-11-16', '2026-11-23', '2026-11-30'];
    const FLAT = (ex) => days.map((d) => ({ ts: Date.parse(d + 'T17:00:00'), dayName: 'GK', durationMs: 3e6, volume: 0,
      sets: ex.map((e) => ({ ex: e, w: 100, r: 5, rpe: 8 })) }));
    const P5 = [{ id: 'gk', type: 'gym', name: 'GK', ex: [{ n: 'Bankdrücken (LH)', s: '4×5-8' }, { n: 'Kniebeuge (LH)', s: '4×5-8' }] }];
    const mk = (user) => { const c = loadApp({ plan: P5, history: FLAT(['Bankdrücken (LH)', 'Kniebeuge (LH)']), user, meso: { start: Date.parse('2026-11-16T00:00:00') } }, { now: '2026-12-02T10:00:00' });
      c.mesoWeek = () => 3; c.deloadActive = () => false; return c; };
    assert.ok(mk({}).needsDeload(), 'ohne Verletzung: Deload-Vorschlag');
    assert.equal(mk({ injury: { region: 'back', since: '2026-12-01' } }).needsDeload(), null);
    const noPrev = PLAN().map((d) => Object.assign(d, { ex: (d.ex || []).filter((e) => !/Nordic|Copenhagen/.test(e.n)) }));
    assert.ok(app({ user: { trainingGoal: 'athlete' }, plan: noPrev }).missingPrevent().length > 0, 'gesund: Hinweis');
    const at = app({ user: { trainingGoal: 'athlete', injury: { region: 'leg_l', since: '2026-12-07' } }, plan: noPrev });
    assert.deepEqual(plain(at.missingPrevent()), [], 'kein "Nordic einplanen?" bei Bein-Verletzung');
  });
}
