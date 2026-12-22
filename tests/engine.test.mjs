// Determinism + rules engine checks. Run: node tests/engine.test.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const E = require('../game/js/engine.js');
const B = require('../game/js/bots.js');

const [sprint, sprint2, marge, taktik, taktik2, zufall] = B.REGISTRY;

// 1. Determinism: same seed + same bots => byte-identical log & hash
for (const [a, b, seed] of [[sprint, taktik, 42], [marge, zufall, 7], [taktik2, sprint2, 1000]]) {
  const l1 = E.runDuel(a, b, seed);
  const l2 = E.runDuel(a, b, seed);
  assert.equal(JSON.stringify(l1), JSON.stringify(l2), 'logs must be byte-identical');
  assert.equal(l1.hash, l2.hash);
  assert.match(l1.hash, /^[0-9a-f]{12}$/);
}

// 2. Duel shape: 30 orders, two runs, swapped seats
const log = E.runDuel(sprint, taktik, 42);
assert.equal(log.runs.length, 2);
for (const r of log.runs) assert.equal(r.orders.length, 30);
assert.deepEqual(log.runs[0].seatIds, [sprint.id, taktik.id]);
assert.deepEqual(log.runs[1].seatIds, [taktik.id, sprint.id]);

// 3. Order bounds: size 1-5, cap 8-28
for (const r of log.runs) for (const o of r.orders) {
  assert.ok(o.size >= 1 && o.size <= 5);
  assert.ok(o.priceCap >= 8 && o.priceCap <= 28);
}

// 4. Bid validity & winner rules
for (const r of log.runs) for (const o of r.orders) {
  let winner = null;
  o.bids.forEach((b, seat) => {
    if (b.valid) {
      assert.ok(b.bid > 3 * o.size, 'valid bid beats cost');
      assert.ok(b.bid <= o.priceCap, 'valid bid within cap');
      if (winner === null || b.bid < o.bids[winner].bid) winner = seat;
      else if (b.bid === o.bids[winner].bid) winner = Math.min(winner, seat); // seat priority
    }
  });
  assert.equal(o.winnerSeat, winner);
  if (winner !== null) {
    assert.equal(o.profit, o.bids[winner].bid - 3 * o.size);
    assert.ok(o.capacities[winner] <= 24 - o.size);
  }
}

// 5. Capacity monotonic per run, never negative
for (const r of log.runs) {
  let prev = [24, 24];
  for (const o of r.orders) {
    assert.ok(o.capacities[0] >= 0 && o.capacities[1] >= 0);
    assert.ok(o.capacities[0] <= prev[0] && o.capacities[1] <= prev[1]);
    prev = o.capacities;
  }
}

// 6. Scores & result consistent
const total = log.runs.flatMap(r => r.orders).reduce((s, o) => s + o.profit, 0);
assert.equal(total, log.totals.A + log.totals.B);
assert.equal(log.result, log.totals.A > log.totals.B ? 'A' : log.totals.B > log.totals.A ? 'B' : 'draw');

// 7. Full leaderboard is deterministic
const lb = () => B.REGISTRY.flatMap((a, i) => B.REGISTRY.slice(i + 1).map(b => [1, 2, 3].map(s => E.runDuel(a, b, s).hash).join(','))).join('|');
assert.equal(lb(), lb());

// 8. Seat swap symmetry: A-vs-B totals swap when duel order swaps
const ab = E.runDuel(sprint, taktik, 9);
const ba = E.runDuel(taktik, sprint, 9);
assert.equal(ab.totals.A, ba.totals.B);
assert.equal(ab.totals.B, ba.totals.A);

console.log('All engine tests passed.');
