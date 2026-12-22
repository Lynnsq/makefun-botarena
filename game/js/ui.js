/* BotArena UI: five screens (Arena / Replay / Leaderboard / Versions / Developer).
 * Vanilla JS, no network. All state lives in App. */
(function () {
  'use strict';
  var E = window.BotArenaEngine;
  var B = window.BotArenaBots;

  var App = {
    arena: { log: null, step: 0, playing: false, timer: null },
    replay: { log: null, step: 0, playing: false, timer: null, imported: false },
    lastLog: null
  };
  window.BotArenaApp = App;

  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }
  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
  function botLabel(bot) { return bot.name + ' v' + bot.version; }
  function botKey(bot) { return bot.id + '@' + bot.version; }

  /* ---------- shared: timeline over the 60 orders (2 runs x 30) ---------- */
  function duelTimeline(log) {
    var t = [];
    var totalA = 0, totalB = 0, capA = E.START_CAPACITY, capB = E.START_CAPACITY;
    var keyA = log.bots[0].name + '@' + log.bots[0].version;
    for (var r = 0; r < 2; r++) {
      var run = log.runs[r];
      capA = E.START_CAPACITY; capB = E.START_CAPACITY;
      for (var i = 0; i < run.orders.length; i++) {
        var o = run.orders[i];
        if (o.winner !== null) {
          var wKey = o.bids[o.winnerSeat].bot + '@' + o.bids[o.winnerSeat].version;
          if (wKey === keyA) { totalA += o.profit; capA -= o.size; }
          else { totalB += o.profit; capB -= o.size; }
        }
        t.push({ run: r, order: o, totalA: totalA, totalB: totalB, capA: capA, capB: capB });
      }
    }
    return t;
  }

  /* ---------- shared: playback wiring ---------- */
  function wirePlayback(prefix, get) {
    var playBtn = $(prefix + '-play');
    function render() { renderViewer(prefix, get()); }
    function setStep(s) {
      var st = get();
      st.step = Math.max(0, Math.min(60, s));
      $(prefix + '-slider').value = st.step;
      $(prefix + '-progress').textContent = st.step + ' / 60';
      render();
    }
    function stop() {
      var st = get();
      st.playing = false;
      if (st.timer) { clearInterval(st.timer); st.timer = null; }
      playBtn.textContent = '▶ 播放';
    }
    playBtn.addEventListener('click', function () {
      var st = get();
      if (!st.log) return;
      if (st.playing) { stop(); return; }
      if (st.step >= 60) setStep(0);
      st.playing = true;
      playBtn.textContent = '⏸ 暂停';
      st.timer = setInterval(function () {
        if (st.step >= 60) { stop(); return; }
        setStep(st.step + 1);
      }, 650);
    });
    $(prefix + '-fwd').addEventListener('click', function () { stop(); setStep(get().step + 1); });
    $(prefix + '-back').addEventListener('click', function () { stop(); setStep(get().step - 1); });
    $(prefix + '-slider').addEventListener('input', function () { stop(); setStep(parseInt(this.value, 10)); });
    return { setStep: setStep, stop: stop };
  }

  function fillBotSelect(select, selectedKey) {
    select.innerHTML = '';
    B.REGISTRY.forEach(function (bot) {
      var opt = el('option', null, botLabel(bot));
      opt.value = botKey(bot);
      select.appendChild(opt);
    });
    if (selectedKey) select.value = selectedKey;
  }

  /* ---------- Arena viewer ---------- */
  function renderViewer(prefix, st) {
    var log = st.log;
    if (!log) return;
    var tl = st.timeline || (st.timeline = duelTimeline(log));
    var cur = st.step > 0 ? tl[st.step - 1] : null;
    var cap = cur || { capA: E.START_CAPACITY, capB: E.START_CAPACITY, totalA: 0, totalB: 0 };

    var sideA = $(prefix + '-side-a'), sideB = $(prefix + '-side-b');
    if (sideA) { // arena layout
      sideA.className = 'duelist a';
      sideA.innerHTML = '<h3>' + esc(log.bots[0].name) + ' <span class="muted">v' + esc(log.bots[0].version) + '</span></h3>' +
        '<div class="desc">' + esc(botDesc(log.bots[0])) + '</div>' +
        '<div>容量 ' + cap.capA + ' / ' + E.START_CAPACITY + '</div>' +
        '<div class="capbar"><i style="width:' + (cap.capA / E.START_CAPACITY * 100) + '%"></i></div>';
      sideB.className = 'duelist b';
      sideB.innerHTML = '<h3>' + esc(log.bots[1].name) + ' <span class="muted">v' + esc(log.bots[1].version) + '</span></h3>' +
        '<div class="desc">' + esc(botDesc(log.bots[1])) + '</div>' +
        '<div style="text-align:right">容量 ' + cap.capB + ' / ' + E.START_CAPACITY + '</div>' +
        '<div class="capbar"><i style="width:' + (cap.capB / E.START_CAPACITY * 100) + '%"></i></div>';
      var score = $(prefix + '-score');
      if (st.step >= 60) {
        var res = log.result === 'draw' ? '平局' : (log.result === 'A' ? log.bots[0].name : log.bots[1].name) + ' 胜';
        score.innerHTML = cap.totalA + ' : ' + cap.totalB + '<span class="vs result-final">' + esc(res) + '</span>';
      } else {
        score.innerHTML = cap.totalA + ' : ' + cap.totalB + '<span class="vs">实时比分（步 ' + st.step + '）</span>';
      }
      renderCurrentOrder(prefix, cur, log);
      renderStream(prefix, st, tl);
    }
    if (prefix === 'replay') renderReplaySteps(st, tl);
  }

  function botDesc(botInfo) {
    var bot = B.byId(botInfo.name === 'Custom' ? 'custom' : null) || null;
    for (var i = 0; i < B.REGISTRY.length; i++) {
      if (B.REGISTRY[i].name === botInfo.name && B.REGISTRY[i].version === botInfo.version) return B.REGISTRY[i].description;
    }
    return botInfo.name + ' v' + botInfo.version;
  }

  function bidText(b) {
    if (b.pass) return '放弃';
    if (!b.valid) return '无效出价 ' + b.bid;
    return String(b.bid);
  }

  function renderCurrentOrder(prefix, cur, log) {
    var box = $(prefix + '-current');
    if (!box) return;
    if (!cur) {
      box.innerHTML = '<p class="muted">点击「开始对决」，然后用播放 / 单步逐单查看 60 单（两遍订单序列，第二遍交换座位）。</p>';
      return;
    }
    var o = cur.order;
    var b0 = o.bids[0], b1 = o.bids[1];
    var cls0 = o.winnerSeat === 0 ? 'bid winner' : 'bid';
    var cls1 = o.winnerSeat === 1 ? 'bid winner' : 'bid';
    box.innerHTML =
      '<div class="order-card">' +
      '<div class="meta"><span>第 ' + (cur.run + 1) + ' 遍 · 单 #' + (o.index + 1) + '</span>' +
      '<span>大小 ' + o.size + ' 单位</span><span>价格上限 ' + o.priceCap + '</span>' +
      '<span>成本 ' + (o.size * E.COST_PER_UNIT) + '</span>' +
      (o.winner !== null ? '<span>赢家利润 +' + o.profit + '</span>' : '<span>无人得单</span>') + '</div>' +
      '<div class="' + cls0 + '"><h4>座位 0 · ' + esc(b0.bot) + ' v' + esc(b0.version) + '</h4><div class="amount">' + esc(bidText(b0)) + '</div>' +
      (b0.valid ? '' : '<div class="muted">' + esc(b0.reason) + '</div>') + '</div>' +
      '<div class="' + cls1 + '"><h4>座位 1 · ' + esc(b1.bot) + ' v' + esc(b1.version) + '</h4><div class="amount">' + esc(bidText(b1)) + '</div>' +
      (b1.valid ? '' : '<div class="muted">' + esc(b1.reason) + '</div>') + '</div>' +
      '<div class="explain">' + esc(E.explainOrder(o)) + '</div></div>';
  }

  function renderStream(prefix, st, tl) {
    var stream = $(prefix + '-stream');
    if (!stream) return;
    var log = st.log;
    var html = '<div class="run-label">第 1 遍 · ' + esc(log.bots[0].name) + ' 座位0 vs ' + esc(log.bots[1].name) + ' 座位1</div>';
    for (var g = 0; g < 60; g++) {
      var e = tl[g];
      var done = g < st.step;
      var cur = g === st.step - 1;
      var cls = 'cell';
      if (done) cls += e.order.winner === null ? ' none' : (e.order.bids[e.order.winnerSeat].bot === log.bots[0].name && e.order.bids[e.order.winnerSeat].version === log.bots[0].version ? ' a' : ' b');
      if (cur) cls += ' current';
      var label = done ? (e.order.winner === null ? '—' : (e.order.bids[e.order.winnerSeat].bot === log.bots[0].name ? 'A' : 'B')) : String(e.order.size);
      html += '<div class="' + cls + '" title="单#' + (e.order.index + 1) + ' 大小' + e.order.size + ' 上限' + e.order.priceCap + '">' + label +
        (done && e.order.winner !== null ? '<span class="p">+' + e.order.profit + '</span>' : '') + '</div>';
      if (g === 29) html += '<div class="run-label">第 2 遍 · 交换座位</div>';
    }
    stream.innerHTML = html;
  }

  /* ---------- Replay step list ---------- */
  function renderReplaySteps(st, tl) {
    var list = $('replay-steps');
    var log = st.log;
    var html = '';
    for (var g = 0; g < 60; g++) {
      var e = tl[g];
      var o = e.order;
      var state = g < st.step ? '' : (g === st.step - 1 ? 'active' : 'future');
      var win = o.winner === null ? '<span class="badge">— 无人得单</span>' :
        '<span class="badge ' + (o.bids[o.winnerSeat].bot === log.bots[0].name ? 'a">A' : 'b">B') + '</span> ' + esc(o.winner);
      var bids = o.bids.map(function (b) {
        return esc(b.bot) + ': ' + esc(bidText(b)) + (b.valid ? '' : '（' + esc(b.reason) + '）');
      }).join('　');
      html += '<li class="' + state + '"><span>R' + (e.run + 1) + ' · 单#' + (o.index + 1) + '<br>大小' + o.size + ' · 上限' + o.priceCap + '</span>' +
        '<span class="reason">' + esc(E.explainOrder(o)) + '<br><span class="muted">' + bids + '</span></span>' +
        '<span>' + win + '<br><span class="muted">比分 ' + e.totalA + ' : ' + e.totalB + '</span></span></li>';
    }
    list.innerHTML = html;
    var sum = $('replay-summary');
    var res = log.result === 'draw' ? '平局' : (log.result === 'A' ? log.bots[0].name : log.bots[1].name) + ' 获胜';
    sum.innerHTML = '<b>' + esc(log.bots[0].name) + ' v' + esc(log.bots[0].version) + '</b> ' + log.totals.A +
      ' : ' + log.totals.B + ' <b>' + esc(log.bots[1].name) + ' v' + esc(log.bots[1].version) + '</b>' +
      ' — <span class="result-final">' + esc(res) + '</span> <span class="muted">种子 ' + log.seed + ' · 日志哈希 ' + log.hash + '</span>';
  }

  /* ---------- Arena wiring ---------- */
  var arenaCtl = wirePlayback('arena', function () { return App.arena; });
  function arenaStart(seedOverride, stepOverride) {
    var aKey = $('arena-a').value, bKey = $('arena-b').value;
    var seed = seedOverride !== undefined ? seedOverride : parseInt($('arena-seed').value, 10) || 0;
    $('arena-seed').value = seed;
    var botA = B.byKey(aKey), botB = B.byKey(bKey);
    arenaCtl.stop();
    App.arena.log = E.runDuel(botA, botB, seed);
    App.arena.timeline = null;
    App.arena.step = 0;
    App.lastLog = App.arena.log;
    $('arena-hash').textContent = '种子 ' + seed + ' · 日志哈希 ' + App.arena.log.hash;
    $('arena-slider').disabled = false;
    ['arena-play', 'arena-back', 'arena-fwd'].forEach(function (id) { $(id).disabled = false; });
    $('dev-export').disabled = false;
    arenaCtl.setStep(stepOverride !== undefined ? stepOverride : 0);
  }
  $('arena-start').addEventListener('click', function () { arenaStart(); });

  /* ---------- Replay wiring ---------- */
  var replayCtl = wirePlayback('replay', function () { return App.replay; });
  function replayLoad(seedOverride, stepOverride) {
    var seed = seedOverride !== undefined ? seedOverride : parseInt($('replay-seed').value, 10) || 0;
    $('replay-seed').value = seed;
    var botA = B.byKey($('replay-a').value), botB = B.byKey($('replay-b').value);
    setReplayLog(E.runDuel(botA, botB, seed), false);
    replayCtl.setStep(stepOverride !== undefined ? stepOverride : 0);
  }
  function setReplayLog(log, imported) {
    replayCtl.stop();
    App.replay.log = log;
    App.replay.timeline = null;
    App.replay.step = 0;
    App.replay.imported = imported;
    App.lastLog = log;
    $('replay-hash').textContent = '种子 ' + log.seed + ' · 日志哈希 ' + log.hash;
    $('replay-slider').disabled = false;
    ['replay-play', 'replay-back', 'replay-fwd'].forEach(function (id) { $(id).disabled = false; });
    $('dev-export').disabled = false;
  }
  $('replay-load').addEventListener('click', function () { replayLoad(); });
  $('replay-import').addEventListener('change', function (ev) {
    readLogFile(ev.target.files[0], function (log) { setReplayLog(log, true); replayCtl.setStep(60); switchScreen('replay'); });
    ev.target.value = '';
  });

  function readLogFile(file, cb) {
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var log = JSON.parse(reader.result);
        if (!log || log.format !== 'botarena-duel@1' || !Array.isArray(log.runs)) throw new Error('不是有效的 BotArena 对决日志');
        cb(log);
      } catch (err) { alert('导入失败: ' + err.message); }
    };
    reader.readAsText(file);
  }

  /* ---------- Leaderboard ---------- */
  var LB_SEEDS = [1, 2, 3, 4, 5, 6, 7, 8];
  function computeLeaderboard() {
    var bots = B.REGISTRY;
    var rows = {};
    var matrix = {};
    bots.forEach(function (a) {
      rows[botKey(a)] = { bot: a, played: 0, w: 0, d: 0, l: 0, pts: 0, score: 0, against: 0 };
      matrix[botKey(a)] = {};
      bots.forEach(function (b) { if (a !== b) matrix[botKey(a)][botKey(b)] = { w: 0, d: 0, l: 0 }; });
    });
    for (var i = 0; i < bots.length; i++) {
      for (var j = i + 1; j < bots.length; j++) {
        var a = bots[i], b = bots[j];
        LB_SEEDS.forEach(function (seed) {
          var log = E.runDuel(a, b, seed);
          var ra = rows[botKey(a)], rb = rows[botKey(b)];
          ra.played++; rb.played++;
          ra.score += log.totals.A; ra.against += log.totals.B;
          rb.score += log.totals.B; rb.against += log.totals.A;
          var m = matrix[botKey(a)][botKey(b)], m2 = matrix[botKey(b)][botKey(a)];
          if (log.result === 'A') { ra.w++; rb.l++; ra.pts += 3; m.w++; m2.l++; }
          else if (log.result === 'B') { rb.w++; ra.l++; rb.pts += 3; m.l++; m2.w++; }
          else { ra.d++; rb.d++; ra.pts++; rb.pts++; m.d++; m2.d++; }
        });
      }
    }
    var arr = bots.map(function (b) { return rows[botKey(b)]; });
    arr.sort(function (x, y) { return y.pts - x.pts || (y.score - y.against) - (x.score - x.against) || y.score - x.score; });
    return { rows: arr, matrix: matrix };
  }
  function renderLeaderboard() {
    var lb = computeLeaderboard();
    $('lb-meta').textContent = '· ' + B.REGISTRY.length + ' 个 bot · ' + (B.REGISTRY.length * (B.REGISTRY.length - 1) / 2) + ' 对组合 × ' + LB_SEEDS.length + ' 种子（每场含两种座位顺序）';
    var html = '<table><tr><th class="l">#</th><th class="l">Bot</th><th>场次</th><th>胜</th><th>平</th><th>负</th><th>联赛积分</th><th>场均得分</th><th>场均净胜</th></tr>';
    lb.rows.forEach(function (r, idx) {
      html += '<tr class="' + (idx === 0 ? 'hl' : '') + '"><td class="l">' + (idx + 1) + '</td><td class="l">' +
        esc(botLabel(r.bot)) + '</td><td>' + r.played + '</td><td>' + r.w + '</td><td>' + r.d + '</td><td>' + r.l +
        '</td><td><b>' + r.pts + '</b></td><td>' + (r.score / r.played).toFixed(1) + '</td><td>' +
        ((r.score - r.against) / r.played).toFixed(1) + '</td></tr>';
    });
    $('lb-table').innerHTML = html + '</table>';
    var mh = '<table><tr><th class="l">行 \\ 列</th>';
    lb.rows.forEach(function (r) { mh += '<th>' + esc(r.bot.name) + '<br><span class="muted">v' + esc(r.bot.version) + '</span></th>'; });
    mh += '</tr>';
    lb.rows.forEach(function (r) {
      mh += '<tr class="' + (r.bot.id === 'sprint' ? '' : '') + '"><td class="l">' + esc(botLabel(r.bot)) + '</td>';
      lb.rows.forEach(function (c) {
        if (r.bot === c.bot) { mh += '<td class="muted">—</td>'; return; }
        var m = lb.matrix[botKey(r.bot)][botKey(c.bot)];
        mh += '<td>' + m.w + '胜 ' + m.d + '平 ' + m.l + '负</td>';
      });
      mh += '</tr>';
    });
    $('lb-matrix').innerHTML = mh + '</table>';
  }

  /* ---------- Version comparison ---------- */
  var VER_SEEDS = [1, 2, 3];
  function runVersionCompare(xKey, yKey) {
    var X = B.byKey(xKey), Y = B.byKey(yKey);
    var oppKeys = [$('ver-o1').value, $('ver-o2').value, $('ver-o3').value];
    var resHtml = '<table><tr><th class="l">对手</th><th>种子</th><th>X: ' + esc(botLabel(X)) + '</th><th>Y: ' + esc(botLabel(Y)) + '</th><th>Δ (X−Y)</th><th>更好</th></tr>';
    var diffHtml = '';
    var agg = { x: 0, y: 0, draw: 0 };
    oppKeys.forEach(function (oKey) {
      var O = B.byKey(oKey);
      VER_SEEDS.forEach(function (seed) {
        var dx = E.runDuel(X, O, seed);
        var dy = E.runDuel(Y, O, seed);
        var better = dx.totals.A > dy.totals.A ? 'X' : dx.totals.A < dy.totals.A ? 'Y' : '持平';
        if (better === 'X') agg.x++; else if (better === 'Y') agg.y++; else agg.draw++;
        resHtml += '<tr><td class="l">' + esc(botLabel(O)) + '</td><td>' + seed + '</td><td>' + dx.totals.A +
          '</td><td>' + dy.totals.A + '</td><td>' + (dx.totals.A - dy.totals.A) + '</td><td>' + better + '</td></tr>';
        // diff orders: same opponent, same seed, aligned seats (both X and Y sit as A)
        for (var r = 0; r < 2; r++) {
          for (var i = 0; i < 30; i++) {
            var ox = dx.runs[r].orders[i], oy = dy.runs[r].orders[i];
            if (ox.winner === oy.winner && ox.profit === oy.profit) continue;
            diffHtml += '<div class="diff-line">对手 ' + esc(botLabel(O)) + ' · 种子 ' + seed + ' · R' + (r + 1) + ' 单#' + (i + 1) +
              '（大小 ' + ox.size + ' 上限 ' + ox.priceCap + '）<br>　X 侧: ' + esc(E.explainOrder(ox)) + '<br>　Y 侧: ' + esc(E.explainOrder(oy)) + '</div>';
          }
        }
      });
    });
    resHtml += '</table><p class="result-final">X 胜 ' + agg.x + ' · Y 胜 ' + agg.y + ' · 持平 ' + agg.draw + '（共 ' + (agg.x + agg.y + agg.draw) + ' 场，种子 ' + VER_SEEDS.join('–') + '）</p>';
    $('ver-results').innerHTML = resHtml;
    $('ver-diff').innerHTML = diffHtml || '<p class="muted">所有订单结果一致 — 两个版本在该对手集与种子下行为等价。</p>';
  }
  $('ver-run').addEventListener('click', function () { runVersionCompare($('ver-x').value, $('ver-y').value); });

  /* ---------- Developer ---------- */
  $('dev-run').addEventListener('click', function () {
    var code = $('dev-code').value;
    var decide;
    try {
      decide = new Function('state', '"use strict";' + code);
    } catch (err) { $('dev-result').innerHTML = '<p style="color:var(--b)">语法错误: ' + esc(err.message) + '</p>'; return; }
    var custom = { id: 'custom', name: 'Custom', version: '0.1', description: 'user-defined', decide: decide };
    var opp = B.byKey($('dev-opp').value);
    var seed = parseInt($('dev-seed').value, 10) || 0;
    var log;
    try { log = E.runDuel(custom, opp, seed); }
    catch (err) { $('dev-result').innerHTML = '<p style="color:var(--b)">运行错误: ' + esc(err.message) + '</p>'; return; }
    App.lastLog = log;
    $('dev-hash').textContent = '种子 ' + seed + ' · 日志哈希 ' + log.hash;
    $('dev-export').disabled = false;
    var res = log.result === 'draw' ? '平局' : (log.result === 'A' ? 'Custom' : opp.name) + ' 胜';
    $('dev-result').innerHTML = '<p class="result-final">Custom ' + log.totals.A + ' : ' + log.totals.B + ' ' + esc(botLabel(opp)) + ' — ' + esc(res) + '</p>';
  });

  $('dev-export').addEventListener('click', function () {
    if (!App.lastLog) return;
    var blob = new Blob([JSON.stringify(App.lastLog, null, 2)], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'botarena-duel-seed' + App.lastLog.seed + '-' + App.lastLog.hash + '.json';
    a.click();
    URL.revokeObjectURL(a.href);
  });
  $('dev-import').addEventListener('change', function (ev) {
    readLogFile(ev.target.files[0], function (log) {
      setReplayLog(log, true);
      switchScreen('replay');
      replayCtl.setStep(60);
    });
    ev.target.value = '';
  });

  /* ---------- Tabs & boot ---------- */
  function switchScreen(name) {
    document.querySelectorAll('#tabs button').forEach(function (b) {
      b.classList.toggle('active', b.dataset.screen === name);
    });
    document.querySelectorAll('.screen').forEach(function (s) {
      s.classList.toggle('active', s.id === 'screen-' + name);
    });
    if (name === 'leaderboard') renderLeaderboard();
  }
  document.querySelectorAll('#tabs button').forEach(function (b) {
    b.addEventListener('click', function () { switchScreen(b.dataset.screen); });
  });

  function boot() {
    ['arena-a', 'arena-b', 'replay-a', 'replay-b', 'ver-x', 'ver-y', 'ver-o1', 'ver-o2', 'ver-o3', 'dev-opp'].forEach(function (id) { fillBotSelect($(id)); });
    $('arena-b').value = 'taktik@1.0';
    $('replay-b').value = 'taktik@1.0';
    $('ver-x').value = 'taktik@1.0';
    $('ver-y').value = 'taktik@1.1';
    $('ver-o1').value = 'sprint@1.0';
    $('ver-o2').value = 'marge@1.0';
    $('ver-o3').value = 'zufall@1.0';
    arenaStart(42, 0);
    replayLoad(42, 0);
    applyUrlParams();
  }

  /* Deep-link / screenshot mode: ?screen=arena&a=..&b=..&seed=42&step=13 */
  function applyUrlParams() {
    var q = new URLSearchParams(location.search);
    var screen = q.get('screen');
    if (!screen) return;
    if (screen !== 'arena' && screen !== 'replay') {
      switchScreen(screen);
      if (screen === 'versions') runVersionCompare($('ver-x').value, $('ver-y').value);
      return;
    }
    switchScreen(screen);
    var seed = q.has('seed') ? parseInt(q.get('seed'), 10) : 42;
    var step = q.has('step') ? parseInt(q.get('step'), 10) : 0;
    if (q.get('a')) $(screen + '-a').value = q.get('a');
    if (q.get('b')) $(screen + '-b').value = q.get('b');
    if (screen === 'arena') arenaStart(seed, step);
    else replayLoad(seed, step);
  }
  boot();
})();
