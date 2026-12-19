// feat/year-review – Jahresrückblick aus dem Log (synthetische Daten)
export const title = 'Jahresrückblick · Zahlen aus dem Log, sichtbar Dez–Jan';

const plain = (x) => JSON.parse(JSON.stringify(x));

export default function ({ test, assert, loadApp }) {
  const S = (ex, w, r, rpe) => ({ ex, w, r, rpe: rpe || 8 });
  const history = [
    // Vorjahr – darf nicht mitzählen
    { ts: Date.parse('2025-12-30T17:00:00'), sets: [S('Bankdrücken', 80, 8)] },
    // Mo 5.1.2026
    { ts: Date.parse('2026-01-05T17:00:00'), sets: [S('Bankdrücken', 80, 8), S('Bankdrücken', 80, 8), S('Kniebeuge', 100, 5)] },
    // Mo 2.3.2026
    { ts: Date.parse('2026-03-02T17:00:00'), sets: [S('Bankdrücken', 90, 8), S('Bankdrücken', 90, 7)] },
    // Mi 9.12.2026
    { ts: Date.parse('2026-12-09T17:00:00'), sets: [S('Kniebeuge', 120, 5), { ex: 'Plank', w: 0, r: 0, secs: 60 }] },
    // leere Session zählt nicht
    { ts: Date.parse('2026-12-10T17:00:00'), sets: [] },
  ];

  test('Zahlen: Workouts, Sätze, Wdh, kg, Elefanten, Lieblingstag, Top-Übung', () => {
    const c = loadApp({ history: plain(history) }, { now: '2026-12-19T12:00:00' });
    const before = JSON.stringify(c.AppState);
    const r = plain(c.yearReview(2026));
    assert.equal(r.workouts, 3);
    assert.equal(r.sets, 7);
    assert.equal(r.reps, 8 + 8 + 5 + 8 + 7 + 5);
    assert.equal(r.kg, 640 + 640 + 500 + 720 + 630 + 600);
    assert.equal(r.elephants, 0.7);
    assert.deepEqual(r.days, [2, 0, 1, 0, 0, 0, 0]);
    assert.equal(r.favDay, 0, 'Montag');
    assert.equal(r.months[0], 1); assert.equal(r.months[2], 1); assert.equal(r.months[11], 1);
    assert.equal(r.topEx, 'Bankdrücken');
    assert.equal(r.topMuscle, 'brust');
    assert.ok(r.exBest['Bankdrücken'].last > r.exBest['Bankdrücken'].first, 'E1RM Jan → Mär gestiegen');
    assert.equal(JSON.stringify(c.AppState), before, 'speichert nichts');
  });

  test('Karte: im Dezember zugeklappt, aufgeklappt mit Elefanten und Lieblingstag', () => {
    const c = loadApp({ history: plain(history) }, { now: '2026-12-19T12:00:00' });
    c.renderLog();
    const card = c.document.getElementById('yearReviewCard');
    assert.equal(card.hidden, false);
    assert.match(card.innerHTML, /Jahresrückblick 2026/);
    assert.match(card.innerHTML, /3 Workouts/);
    assert.doesNotMatch(card.innerHTML, /Elefanten/, 'zugeklappt');
    c.toggleYearReview();
    assert.match(card.innerHTML, /0,7 Elefanten/);
    assert.match(card.innerHTML, /Lieblingstag: <b>Montag<\/b>/);
    assert.match(card.innerHTML, /Top-Übung: <b>Bankdrücken<\/b> · 4 Sätze · E1RM \d+ → \d+ kg \(Jan–Mär\)/);
  });

  test('Januar zeigt das Vorjahr, sonst ist die Karte aus', () => {
    const jan = loadApp({ history: plain(history) }, { now: '2027-01-10T12:00:00' });
    assert.equal(jan.yearReviewYear(Date.parse('2027-01-10T12:00:00')), 2026);
    jan.renderLog();
    assert.match(jan.document.getElementById('yearReviewCard').innerHTML, /Jahresrückblick 2026/);
    const jun = loadApp({ history: plain(history) }, { now: '2026-06-10T12:00:00' });
    jun.renderLog();
    assert.equal(jun.document.getElementById('yearReviewCard').hidden, true);
    const empty = loadApp({}, { now: '2026-12-19T12:00:00' });
    empty.renderLog();
    assert.equal(empty.document.getElementById('yearReviewCard').hidden, true, 'ohne Training keine Karte');
  });
}
