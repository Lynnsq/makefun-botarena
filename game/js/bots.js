/* BotArena built-in bots. Every bot is a plain object:
 *   { id, name, version, description, decide(state) -> integer | 'pass' }
 * decide() receives only the sealed-bid visible state built by the engine
 * and must be a pure function of it (state.rand is seeded per bot+order,
 * so even "random" bots are deterministic for a given duel log seed).
 */
(function (global) {
  'use strict';

  function makeBot(id, name, version, description, decide) {
    return { id: id, name: name, version: version, description: description, decide: decide };
  }

  /* Sprint — 低价竞标赢量: always bids the cheapest legal price (cost+1). */
  var sprintV1 = makeBot('sprint', 'Sprint', '1.0',
    'Always bids the minimum legal price (cost + 1) whenever it can afford the order. Wins on volume with razor-thin margins.',
    function (s) {
      if (s.capacity < s.size) return 'pass';
      return s.minBid <= s.priceCap ? s.minBid : 'pass';
    });

  /* Sprint v1.1 — 同样低价，但担心同价输座位优先权，永远 +1。 */
  var sprintV2 = makeBot('sprint', 'Sprint', '1.1',
    'Same volume strategy as 1.0, but shades every bid up by 1 to dodge tie-losses on seat priority.',
    function (s) {
      if (s.capacity < s.size) return 'pass';
      return s.minBid + 1 <= s.priceCap ? s.minBid + 1 : 'pass';
    });

  /* Marge — 为利润竞标: only plays orders with a fat margin, bids mid-margin. */
  var margeV1 = makeBot('marge', 'Marge', '1.0',
    'Only bids when the order margin (priceCap - cost) is at least 5, then bids the midpoint of the margin — profit over volume.',
    function (s) {
      if (s.capacity < s.size) return 'pass';
      var margin = s.priceCap - s.cost;
      if (margin < 5) return 'pass';
      return s.cost + Math.ceil(margin / 2);
    });

  /* Taktik v1.0 — 根据剩余容量和剩余订单数调整: 按单位利润 (priceCap-cost)/size
   * 挑单，容量/剩余订单预算紧张时跳过平庸大单；座位 1 出价 +1 避免同价
   * 输给座位优先权。 */
  var taktikV1 = makeBot('taktik', 'Taktik', '1.0',
    'Adaptive: bids minimum on orders with margin-per-unit >= 2, passes big mediocre orders when capacity-per-remaining-order runs tight, shades +1 in seat 1 to dodge tie losses.',
    function (s) {
      if (s.capacity < s.size) return 'pass';
      var marginPerUnit = (s.priceCap - s.cost) / s.size;
      var remainingOrders = s.ordersInRun - s.orderIndex;
      var reserve = s.capacity / remainingOrders;
      if (s.size > reserve + 2 && marginPerUnit < 4) return 'pass';
      if (marginPerUnit < 2) return 'pass';
      var bid = s.minBid + (s.seat === 1 ? 1 : 0);
      return bid <= s.priceCap ? bid : 'pass';
    });

  /* Taktik v1.1 — 更保守: 预算余量 +1.5、单位利润门槛 3，座位 1 +2。 */
  var taktikV2 = makeBot('taktik', 'Taktik', '1.1',
    'More conservative than 1.0: margin-per-unit >= 3, tighter capacity reserve, shades +2 in seat 1.',
    function (s) {
      if (s.capacity < s.size) return 'pass';
      var marginPerUnit = (s.priceCap - s.cost) / s.size;
      var remainingOrders = s.ordersInRun - s.orderIndex;
      var reserve = s.capacity / remainingOrders;
      if (s.size > reserve + 1.5 && marginPerUnit < 5) return 'pass';
      if (marginPerUnit < 3) return 'pass';
      var bid = s.minBid + (s.seat === 1 ? 2 : 0);
      return bid <= s.priceCap ? bid : 'pass';
    });

  /* Zufall-fix — 种子伪随机: fixed seeded PRNG decides pass/bid; identical
   * seed + duel => identical "random" behaviour forever. */
  var zufallV1 = makeBot('zufall', 'Zufall-fix', '1.0',
    'Seeded pseudo-random: passes ~20% of orders, otherwise bids uniformly between the minimum legal price and the price cap. Deterministic per seed.',
    function (s) {
      if (s.capacity < s.size) return 'pass';
      if (s.minBid > s.priceCap) return 'pass';
      if (s.rand() < 0.2) return 'pass';
      var span = s.priceCap - s.minBid + 1;
      return s.minBid + Math.floor(s.rand() * span);
    });

  var REGISTRY = [sprintV1, sprintV2, margeV1, taktikV1, taktikV2, zufallV1];

  function byKey(key) {
    for (var i = 0; i < REGISTRY.length; i++) {
      var b = REGISTRY[i];
      if (b.id + '@' + b.version === key) return b;
    }
    return null;
  }

  function byId(botId, version) {
    for (var i = 0; i < REGISTRY.length; i++) {
      var b = REGISTRY[i];
      if (b.id === botId && (!version || b.version === version)) return b;
    }
    return null;
  }

  var api = { REGISTRY: REGISTRY, byKey: byKey, byId: byId, makeBot: makeBot };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; }
  global.BotArenaBots = api;
})(typeof window !== 'undefined' ? window : globalThis);
