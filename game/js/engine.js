/* BotArena deterministic duel engine.
 * Pure functions only: same seed + same two bots => byte-identical duel log.
 */
(function (global) {
  'use strict';

  var COST_PER_UNIT = 3;
  var START_CAPACITY = 24;
  var ORDER_COUNT = 30;
  var PRICE_CAP_MIN = 8;
  var PRICE_CAP_MAX = 28;

  /* mulberry32: tiny deterministic PRNG */
  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* FNV-1a 64-bit over a string -> 12 hex chars (short log hash) */
  function shortHash(str) {
    var h = 0xcbf29ce484222325n;
    var prime = 0x100000001b3n;
    var mask = 0xffffffffffffffffn;
    for (var i = 0; i < str.length; i++) {
      h = (h ^ BigInt(str.charCodeAt(i) & 0xff)) * prime & mask;
    }
    var hex = h.toString(16).padStart(16, '0');
    return hex.slice(0, 12);
  }

  function intSeed(str) {
    return parseInt(shortHash(str).slice(0, 8), 16);
  }

  /* One duel = exactly 30 delivery orders, each needing 1-5 capacity units,
   * price cap 8-28. Generation guarantees at least one valid bid exists:
   * cap >= max(8, 3*size + 1). */
  function generateOrders(seed, count) {
    var n = count || ORDER_COUNT;
    var rng = mulberry32((seed >>> 0) ^ 0x9e3779b9);
    var orders = [];
    for (var i = 0; i < n; i++) {
      var size = 1 + Math.floor(rng() * 5);
      var minCap = Math.max(PRICE_CAP_MIN, COST_PER_UNIT * size + 1);
      var priceCap = minCap + Math.floor(rng() * (PRICE_CAP_MAX - minCap + 1));
      orders.push({ index: i, size: size, priceCap: priceCap });
    }
    return orders;
  }

  /* Visible state handed to a bot. Sealed-bid: only public order data,
   * own capacity, own history and scores. Opponent capacity stays hidden. */
  function makeState(ctx, bot, seat, order, capacity, history) {
    return {
      seed: ctx.seed,
      runIndex: ctx.runIndex,
      orderIndex: order.index,
      seat: seat,
      size: order.size,
      priceCap: order.priceCap,
      capacity: capacity,
      costPerUnit: COST_PER_UNIT,
      cost: COST_PER_UNIT * order.size,
      minBid: COST_PER_UNIT * order.size + 1,
      startCapacity: START_CAPACITY,
      ordersInRun: ORDER_COUNT,
      myScore: ctx.scoresByBot[bot.id],
      opponentScore: ctx.scoresByBot[ctx.opponentOf(bot.id)],
      history: history,
      rand: mulberry32(intSeed(
        ctx.seed + ':' + bot.id + ':' + ctx.runIndex + ':' + order.index
      ))
    };
  }

  function validateBid(raw, order, capacity) {
    var cost = COST_PER_UNIT * order.size;
    if (raw === null || raw === undefined || raw === 'pass' || raw === false) {
      return { bid: null, valid: false, pass: true, reason: 'pass' };
    }
    var bid = typeof raw === 'number' ? Math.trunc(raw) : NaN;
    if (!Number.isFinite(bid)) {
      return { bid: null, valid: false, pass: false, reason: 'invalid: not an integer bid' };
    }
    if (bid <= cost) {
      return { bid: bid, valid: false, pass: false, reason: 'invalid: bid must beat cost ' + cost };
    }
    if (bid > order.priceCap) {
      return { bid: bid, valid: false, pass: false, reason: 'invalid: bid above price cap ' + order.priceCap };
    }
    if (capacity < order.size) {
      return { bid: bid, valid: false, pass: false, reason: 'invalid: insufficient capacity (' + capacity + ' < ' + order.size + ')' };
    }
    return { bid: bid, valid: true, pass: false, reason: 'ok' };
  }

  function safeDecide(bot, state) {
    try {
      var raw = bot.decide(Object.freeze ? deepFreeze(state) : state);
      return raw;
    } catch (err) {
      return { __botError: String(err && err.message ? err.message : err) };
    }
  }

  function deepFreeze(o) {
    Object.freeze(o);
    if (o && typeof o === 'object') {
      Object.keys(o).forEach(function (k) { deepFreeze(o[k]); });
    }
    return o;
  }

  function runDuel(botA, botB, seed) {
    var orders = generateOrders(seed);
    var runs = [];
    var scoresByBot = {};
    scoresByBot[botA.id] = 0;
    scoresByBot[botB.id] = 0;
    var ctx = {
      seed: seed,
      scoresByBot: scoresByBot,
      opponentOf: function (id) { return id === botA.id ? botB.id : botA.id; }
    };

    for (var run = 0; run < 2; run++) {
      ctx.runIndex = run;
      var seatBots = run === 0 ? [botA, botB] : [botB, botA];
      var caps = [START_CAPACITY, START_CAPACITY];
      var hist = [[], []]; // per-seat visible history
      var runOrders = [];

      for (var oi = 0; oi < orders.length; oi++) {
        var order = orders[oi];
        var states = [
          makeState(ctx, seatBots[0], 0, order, caps[0], hist[0].slice()),
          makeState(ctx, seatBots[1], 1, order, caps[1], hist[1].slice())
        ];
        var raw0 = safeDecide(seatBots[0], states[0]);
        var raw1 = safeDecide(seatBots[1], states[1]);
        var raws = [raw0, raw1];
        var botErrors = raws.map(function (r) {
          return r && typeof r === 'object' && r.__botError ? r.__botError : null;
        });
        var bids = [
          validateBid(botErrors[0] ? 'pass' : raws[0], order, caps[0]),
          validateBid(botErrors[1] ? 'pass' : raws[1], order, caps[1])
        ];
        if (botErrors[0]) { bids[0].reason = 'error: ' + botErrors[0]; }
        if (botErrors[1]) { bids[1].reason = 'error: ' + botErrors[1]; }

        var winnerSeat = null;
        var wonBy = 'none';
        var v0 = bids[0].valid, v1 = bids[1].valid;
        if (v0 && v1) {
          if (bids[0].bid < bids[1].bid) { winnerSeat = 0; wonBy = 'lower-bid'; }
          else if (bids[1].bid < bids[0].bid) { winnerSeat = 1; wonBy = 'lower-bid'; }
          else { winnerSeat = 0; wonBy = 'tie-seat-priority'; }
        } else if (v0) { winnerSeat = 0; wonBy = 'opponent-pass'; }
        else if (v1) { winnerSeat = 1; wonBy = 'opponent-pass'; }

        var profit = 0;
        if (winnerSeat !== null) {
          caps[winnerSeat] -= order.size;
          profit = bids[winnerSeat].bid - COST_PER_UNIT * order.size;
          scoresByBot[seatBots[winnerSeat].id] += profit;
        }

        var entry = {
          index: order.index,
          size: order.size,
          priceCap: order.priceCap,
          bids: [
            { seat: 0, bot: seatBots[0].name, version: seatBots[0].version, bid: bids[0].bid, pass: bids[0].pass, valid: bids[0].valid, reason: bids[0].reason },
            { seat: 1, bot: seatBots[1].name, version: seatBots[1].version, bid: bids[1].bid, pass: bids[1].pass, valid: bids[1].valid, reason: bids[1].reason }
          ],
          winnerSeat: winnerSeat,
          winner: winnerSeat === null ? null : seatBots[winnerSeat].name,
          wonBy: wonBy,
          profit: profit,
          capacities: [caps[0], caps[1]],
          scores: [scoresByBot[seatBots[0].id], scoresByBot[seatBots[1].id]]
        };
        runOrders.push(entry);

        for (var s = 0; s < 2; s++) {
          var mine = entry.bids[s];
          var theirs = entry.bids[1 - s];
          hist[s].push({
            run: run,
            orderIndex: order.index,
            size: order.size,
            priceCap: order.priceCap,
            myBid: mine.bid,
            myPass: mine.pass,
            myValid: mine.valid,
            opponentBid: theirs.bid,
            opponentPass: theirs.pass,
            won: winnerSeat === s,
            profit: winnerSeat === s ? profit : 0,
            capacityAfter: caps[s]
          });
        }
      }

      runs.push({
        run: run,
        seatOrder: [seatBots[0].name + ' v' + seatBots[0].version, seatBots[1].name + ' v' + seatBots[1].version],
        seatIds: [seatBots[0].id, seatBots[1].id],
        orders: runOrders,
        capacities: [caps[0], caps[1]]
      });
    }

    var totalA = scoresByBot[botA.id];
    var totalB = scoresByBot[botB.id];
    var log = {
      format: 'botarena-duel@1',
      seed: seed,
      costPerUnit: COST_PER_UNIT,
      startCapacity: START_CAPACITY,
      orderCount: ORDER_COUNT,
      bots: [
        { id: botA.id, name: botA.name, version: botA.version },
        { id: botB.id, name: botB.name, version: botB.version }
      ],
      runs: runs,
      totals: { A: totalA, B: totalB },
      result: totalA > totalB ? 'A' : totalB > totalA ? 'B' : 'draw'
    };
    log.hash = shortHash(JSON.stringify(log));
    return log;
  }

  function explainOrder(entry) {
    if (entry.winner === null) {
      var reasons = entry.bids.filter(function (b) { return !b.pass; }).map(function (b) { return b.bot + ': ' + b.reason; });
      return '无人得单 — ' + (reasons.length ? reasons.join('；') : '双方均放弃');
    }
    var w = entry.bids[entry.winnerSeat];
    var l = entry.bids[1 - entry.winnerSeat];
    if (entry.wonBy === 'lower-bid') {
      return w.bot + ' 以 ' + w.bid + ' < ' + l.bot + ' ' + l.bid + ' 的低有效价得单，利润 +' + entry.profit;
    }
    if (entry.wonBy === 'tie-seat-priority') {
      return '双方同价 ' + w.bid + '，座位优先权给 ' + w.bot + '，利润 +' + entry.profit;
    }
    return w.bot + ' 得单（' + w.bid + '），对手未提交有效出价，利润 +' + entry.profit;
  }

  var api = {
    COST_PER_UNIT: COST_PER_UNIT,
    START_CAPACITY: START_CAPACITY,
    ORDER_COUNT: ORDER_COUNT,
    PRICE_CAP_MIN: PRICE_CAP_MIN,
    PRICE_CAP_MAX: PRICE_CAP_MAX,
    mulberry32: mulberry32,
    shortHash: shortHash,
    generateOrders: generateOrders,
    runDuel: runDuel,
    validateBid: validateBid,
    explainOrder: explainOrder
  };

  if (typeof module !== 'undefined' && module.exports) { module.exports = api; }
  global.BotArenaEngine = api;
})(typeof window !== 'undefined' ? window : globalThis);
