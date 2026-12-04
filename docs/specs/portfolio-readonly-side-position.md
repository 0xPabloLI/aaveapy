# Portfolio 只读侧仍展示已有仓位

## Problem

Portfolio 的 side cell 把「能否编辑」和「有没有仓位」混在同一个 `disabled` 分支里：`CompactInput` 一旦进入禁用路径，只渲染 `sideData.amount`，而钱包同步的仓位金额存在 `sideData.walletValue`、`amount` 保持空串。结果是 reserve 处于 `borrow unavailable` / `Paused` / `Frozen` / `Inactive` / `Reserve unavailable` 时，钱包里已有的 borrow（以及对称的 supply）仓位在行内只剩一个空白只读框。

计算侧没有丢：`portfolioSimulator` 仍把 `walletValue` 计入 `results` / `summary`，APY 与 $/day 也继续按当前值计算。问题只在展示：用户看到一个「有额度但看不见仓位」的输入格。

## Decision

**仓位数据与可编辑性是正交的。**

- 只要 side 里有仓位（钱包基线或手工金额），无论该 side 当前是否允许编辑，都必须渲染出有效仓位值。
- 不允许编辑时，不再渲染 `input`：该侧改为静态文本展示，保留数值、单位、钱包基线（有 override 时）与不可用原因；不提供编辑/清空/单位切换。
- 静态文本不可聚焦、不可输入，点击不会进入编辑态；数值仍可用鼠标选择复制。
- 有效仓位值从统一 view model 推导，不在 JSX 里各自判断 `amount` / `walletValue`：

```ts
resolvePortfolioSideView(sideData, tokenPriceInUsd): {
  hasWallet, hasOverride, hasPosition,
  walletText, walletUnit,
  valueText, valueUnit,
  direction: 'up' | 'down' | 'flat',
  effectiveUsd
}
```

规则：

| 输入 | 有效值 | 单位 | 箭头 |
|---|---|---|---|
| `amount` 空 + `walletValue > 0` | `walletValue` | 按 inputMode（token 无价格时回退 USD） | flat |
| `amount` 非空 + `walletValue > 0` | `amount`（token 时按价格换算） | 按 inputMode | 与 wallet 比较，epsilon 内 flat；token 无有效价格时 flat |
| `amount` 非空 + `walletValue` 为 `null` / `0` | `amount` | 按 inputMode | flat |
| 两者皆空 / wallet 为 `0` | 无 | — | flat |

`walletValue = 0` 与 `null` 一样视为「没有钱包仓位」；这与模拟器 `walletValue > 0` 的判定一致。

token override 但 `tokenPriceInUsd` 缺失或 `<= 0` 时，token 数量无法换算成 USD，也就无法与 USD wallet 基线比较；此时方向固定 `flat`，不显示 `wallet → effective` 或红绿箭头。

`amount` 为空表示「没有 override」，有效值等于钱包基线；这也顺带修正现有「未修改的钱包仓位箭头显示为红色下降」的问题（原实现把空字符串解析成 0 再与 wallet 比较）。

只读态的视觉与可访问性：

- 使用静态文本（不是 `readOnly` input），不可聚焦、不可输入；外层 `role="group"` 承载 `aria-label`，说明 side / 币种 / 数值 / 单位 / 只读原因，避免 `aria-label` 落在 generic span 上失效。
- 有 override 且有效值与 wallet 的差超过 `DELTA_EPSILON` 时才显示 `wallet → effective`；否则只显示一次有效值，避免同一数字重复两遍。
- 显示静态单位标记（`$` 或 `T`），不需要用户从上下文猜单位。
- 显示原因用 lock 图标 + Tooltip；lock 是独立的 focusable button，hover/focus 都可展示原因，静态文本本身不承担焦点。
- 不再用整格 `opacity-40` 压暗数据；静态文本用 muted text + lock 表达不可编辑，不用输入框式边框/底色，避免再次看起来像可点击输入框。
- 长余额在窄列允许换行（`break-all`），不裁切尾数；静态文本仍不可聚焦，lock 保留只读原因。

## Modified Files Impact

| 文件 | 修改内容 | 风险等级 | 评估 |
|------|---------|---------|------|
| `src/lib/portfolioSideDisplay.ts` | 新建纯 view model（有效值 / 单位 / 方向 / 是否有仓位） | Low | 新文件，无既有消费者；纯函数可单测 |
| `src/components/dashboard/PortfolioTablePrimitives.tsx` | `CompactInput` 读态改为静态文本渲染；`disabled` → `readOnly` 语义；编辑态复用同一方向计算 | Medium | 桌面 / 移动共用；现有编辑行为保持不变，仅修正空 override 的箭头与读态展示；单测 + 组件测试覆盖 |
| `src/components/dashboard/PortfolioUnifiedTable.tsx` | 调用点改为 `readOnly` / `readOnlyReason` | Low | 仅重命名 props，`disabledNotice` 计算不变 |
| `src/components/dashboard/MobilePortfolioCard.tsx` | 调用点改为 `readOnly` / `readOnlyReason` | Low | 同上；与桌面共享同一组件 |
| `src/lib/portfolioSimulator.ts` | 无代码修改 | N/A | 仅新增回归测试，钉住「只读不改计算」 |

## Behavioral Scenarios

| # | Scenario | Expected Behavior | Risk | Evidence | Mitigation |
|---|----------|-------------------|------|----------|------------|
| 1 | borrow unavailable + 钱包有 borrow + 无 override | 行内显示钱包 borrow 值，只读；tooltip 说明 Borrow unavailable | Medium | automated test | view model + `CompactInput` 组件测试 |
| 2 | borrow unavailable + 钱包有 borrow + 已有 override | 显示 `wallet → effective`，只读；override 等于 wallet 时只显示一次有效值 | Medium | automated test | 组件测试 |
| 3 | borrow unavailable + 手工 borrow amount | 显示手工金额，只读 | Low | automated test | 组件测试（回归） |
| 4 | borrow unavailable + 无任何 borrow | 显示 `—` 和 lock，不伪造 0 仓位 | Low | automated test | 组件测试 |
| 5 | Paused / Frozen / Inactive | 两侧都走只读渲染，已有仓位仍显示；原因分别为 Paused / unavailable | Medium | automated test | `PortfolioPanel` 集成测试 + `isBorrowDisabled` 既有 helper |
| 6 | reserve 从 `reserves` 缺失 | 两侧只读，已有仓位仍显示，原因为 Reserve unavailable | Medium | automated test | `PortfolioPanel` 集成测试 |
| 7 | supply unavailable 对称场景 | supply 钱包仓位同样可见 | Medium | automated test | view model + 组件测试（side 参数化） |
| 8 | 可编辑 + 钱包仓位无 override | 输入可编辑；箭头 neutral，不再误显示红色下降 | Medium | automated test | 组件测试断言箭头 class |
| 9 | 可编辑 + 钱包仓位有 override | 输入可编辑；箭头方向与有效值相对 wallet 一致 | Medium | automated test | view model 矩阵 + 组件测试 |
| 10 | token 模式 + 有钱包仓位 + 有价格 | 按 token 价格换算后显示 token 值，单位 T | Low | automated test | view model 矩阵 |
| 11 | token 模式 + 无价格 | 钱包值回退 USD 展示，不把 USD 数字标成 token | Low | automated test | view model 矩阵 |
| 12 | 移动端 borrow tab | 与桌面一致的只读仓位展示 | Medium | automated test | `MobilePortfolioCard` 测试 |
| 13 | 只读 borrow 仓位仍参与汇总 | `summary.totalBorrowUsd` 包含钱包 borrow；不改计算 | Medium | automated test | `portfolioSimulator` 回归测试 |
| 14 | 桌面 / 移动实景 | 读态数值、单位、lock、baseline 布局不溢出 | Low | runtime-real-data + human acceptance | 浏览器 harness 截图（桌面 + 390px） |
| 15 | 只读 + override 等于 wallet | 只显示一次有效值，不重复 baseline / 箭头 | Low | automated test | 组件测试 |
| 16 | 只读 + token override + 无有效价格 | 显示 token 有效值；方向 flat，不显示 wallet baseline / 红绿箭头 | Medium | automated test | view model + 组件测试 |

## Out of Scope

- 不改变 `portfolioSimulator` / `rateSimulationCalculator` 的任何计算或 blocked-lane 语义。
- 不改变钱包同步 / `mergeEntriesWithDelta` 的数据写入方式。
- 不修 `amount` = `'0'` 在 simulator 中被当作「无 override」的既有语义（另案）。
- 不把不可编辑 side 改成可编辑（即使 Aave 允许 repay，模拟器当前 blocked lane 没有 after 值）。

## Evidence Plan

1. 先写 `portfolioSideDisplay` 矩阵测试与 `CompactInput` 读态测试，确认在现有实现上红。
2. 实现后跑定向 vitest、全量 `npm test`、`npm run typecheck`、`npm run lint`、`npm run build`。
3. 用临时 Vite harness 渲染桌面 / 390px 两个视口，截图核对数值、单位、baseline、lock 与溢出；harness 跑完删除。
4. 桌面 / 移动集成测试分别覆盖 `borrowDisabled` + 钱包 borrow；`portfolioSimulator` 回归测试钉住汇总仍包含该仓位。

## Implementation Status (2026-12-03)

- 定向测试：`portfolioSideDisplay` 15、`portfolioSimulator` 119、`PortfolioTablePrimitives` 9、`PortfolioPanel` 24、`MobilePortfolioCard` 24、`PortfolioUnifiedTable.layout-guard` 3，全部通过。
- 全量门：`npm test`（4560 passed / 14 skipped / 6 todo）、`npm run typecheck`、`npm run lint`（0 errors；既有 complexity warnings）、`npm run build` + CSP check 均通过。
- 浏览器 harness：桌面 + 390px 截图，read-only 值 `["1,234.56","1,500","2,000","","1,500"]`，`pageErrors=[]`；wallet + override 的 aria 为 `wallet 1,000.00 USD → 1,500 USD (read-only). Borrow unavailable`；tooltip 为 `Borrow unavailable`；120px 窄列无溢出。
- 观察项：harness 手动加 `.dark` 后立刻截图，editable input 因 `transition-colors` 仍处于中间态；600ms 后 computed color 为 `rgb(245, 245, 244)`，read-only 为 `rgb(182, 182, 175)`。不作为本改动的问题处理。

## Follow-up (2026-12-04)

- 验收反馈：只读侧虽然值不可修改，但仍可点击聚焦并出现输入光标，交互上仍像输入框。已改为静态文本渲染：不渲染 `input`、不可聚焦、不可输入；保留 lock（可聚焦，hover/focus 显示原因）、单位、wallet baseline。
- 组件测试新增断言：只读侧不存在 `textbox`，值通过静态 `read-only-side-value` 呈现；集成测试由 `toHaveValue` 改为 `toHaveTextContent`。
- 浏览器 harness 复核（2026-12-04）：3 个只读值均为 `SPAN`，无 `tabindex`、无边框/底色；外层 group 提供可访问名称，lock 为可聚焦 button；页面只剩 1 个 editable input，`[role="textbox"]` 数量为 0；点击只读值后 `document.activeElement` 为 `BODY`，键盘输入 `123` 后只读值与 editable input 均未变化；`pageErrors=[]`。
