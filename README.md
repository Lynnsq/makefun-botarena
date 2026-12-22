# BotArena — 密封竞价配送对决

一个完整可玩的纯静态浏览器应用：自主 bot 策略在**可回放的密封竞价配送对决**中竞争。
桌面 Chrome 直接打开本地文件即可运行，**不发任何网络请求**，无构建步骤。

## 打开方式

直接双击打开 `game/index.html`（或把它拖进桌面 Chrome）。所有界面、对决引擎与内置 bot 均为本地静态文件。

## 规则（密封竞价配送单）

- 一场对决恰好 **30 张配送单**；每单需要 **1–5 个容量单位**，最高支付（价格上限）**8–28 分**。
- 每个 bot 起始 **24 个容量单位**，每容量单位成本 **3 分**。
- 每单双方都能看到：订单大小、价格上限、自己剩余容量。各自提交一个**隐藏整数出价**或**放弃（pass）**。
- 出价有效条件：**整数**、**> 3 × 订单大小**、**≤ 价格上限**、**剩余容量足够**。
- **最低有效出价赢得订单**；出价相同时由**固定座位优先权**（座位 0）决定。
- 赢家消耗容量，赚取 **出价 − 成本**。
- 订单序列打**两遍**，第二遍**交换座位**；总分高者获胜，平分为平局。

## 确定性

相同种子 + 相同两个 bot ⇒ **字节级相同的对决日志**。回放页与实时对决页都显示
`种子 + 12 位十六进制日志哈希`（对日志 JSON 做 FNV-1a 64）。

```bash
node tests/engine.test.mjs   # 验证确定性、规则与座位交换对称性
```

## 五个界面

1. **实时对决** — 选 Bot A / Bot B / 种子，逐单播放；出价、赢家、剩余容量、实时比分可见；支持播放 / 暂停 / 单步前进 / 后退。
2. **回放** — 用种子重建任意对决（或导入导出的日志 JSON），逐步走完每一单，展示每单赢/输的原因。
3. **排行榜** — 全部内置 bot 循环赛（每对组合 × 8 个固定种子 × 两种座位顺序），胜/平/负、联赛积分（胜 3 平 1）、场均得分与交锋矩阵。
4. **版本对比** — bot 版本 X 与 Y 在相同三个对手、相同种子（1–3）上各打 9 场，展示每场差异汇总，并列出**结果发生变化的订单**。
5. **开发者** — bot 接口文档、在线编写自定义 bot 试跑、完整对决日志 JSON 导出与导入。

## Bot 接口

一个 bot 是一个 JavaScript 对象：

```js
const bot = {
  id: 'mybot', name: 'MyBot', version: '1.0',
  description: '一句话策略描述',
  decide(state) {          // 每单调用一次；返回整数出价或 'pass'
    if (state.capacity < state.size) return 'pass';
    if (state.minBid > state.priceCap) return 'pass';
    return state.minBid;   // 最低有效价
  }
};
```

`state` 是密封竞价可见状态：`seed / runIndex / orderIndex / seat / size / priceCap /
capacity / costPerUnit / cost / minBid / startCapacity / ordersInRun / myScore /
opponentScore / history[] / rand()`（`rand` 为按 seed+bot+订单预置的确定性随机数）。

## 添加 bot

编辑 `game/js/bots.js`，用 `makeBot(id, name, version, description, decide)` 创建并加入
`REGISTRY` 数组即可出现在所有下拉框与排行榜中。内置参考实现：

| Bot | 策略 |
| --- | --- |
| Sprint v1.0 / v1.1 | 低价竞标赢量（成本+1；v1.1 永远 +1 防同价丢座位优先权） |
| Marge v1.0 | 为利润竞标：利润 margin < 5 放弃，否则出价 margin 中点 |
| Taktik v1.0 / v1.1 | 按剩余容量/剩余订单数与单位利润挑单，座位 1 加价防同价 |
| Zufall-fix v1.0 | 种子伪随机：20% 放弃，否则在 [minBid, priceCap] 均匀出价 |

##  deep link / 截图模式

`index.html?screen=arena|replay|leaderboard|versions|developer&a=sprint@1.0&b=taktik@1.0&seed=42&step=13`
可直接进入指定界面与步数（用于复现截图）。

## 交付打包（Node 22）

```bash
node main.ts            # 把 game/、screenshots/、dossier.json 复制到 /output
OUTPUT_DIR=dist node main.ts   # 或指定输出目录
```

## 重新生成截图

```bash
./scripts/take-screenshots.sh   # 需要 headless Chrome 与中文字体（fonts-noto-cjk）
```

## 测试

```bash
node tests/engine.test.mjs
```

覆盖：日志字节级确定性、订单边界（30 单、大小 1–5、上限 8–28）、出价有效性、
最低有效价与座位优先权、利润计算、容量单调不减、座位交换对称性、排行榜确定性。

## 许可

MIT，见 `LICENSE`。
