# IntentShare v4 · 代码版还没 take care of 的内容

> 2026-10-28。对照 `17-build-brief-v4.md` 检查。✅ = 这次代码里已经做了；下面列的都是**还没做**或**要你决定**的。
> 标记：🔴 正式 session 前必须解决 ｜ 🟡 建议做 ｜ ⚪ 记录在案即可

## A. 代码 / prototype 里还缺的

| # | 内容 | 状态 | 说明 / 建议 |
|---|---|---|---|
| A1 | **Live Claude API 没跑过** | 🔴 | 这边没有 API key，所有测试都用 mock AI。Prompt 文本已经逐字核对和 artifact 一致，但 `claude-haiku-5-5` / `claude-sonnet-5-5` 的真实输出、latency、JSON 能否稳定 parse 都要在你电脑上跑一次。 |
| A2 | **Survey 没进系统** | 🔴 | §9.2 的 SEQ（每个 task 后）、12 题 Likert、UMUX-Lite、open probes 都不在 app 里，也没有数据表。建议：CMU Qualtrics 表单，第一题填 PID（P07），和 database 用 PID 对上；或者我在 developer mode 里加一个 moderator 触发的 SEQ 面板。**要你选。** |
| A3 | **没有 task 边界** | 🟡 | Database 按 draft（一次 preview）记录，但 study 的单位是 task（participant × persona，可能包含多次 preview 或取消）。SEQ 要对应到 task。建议 developer mode 加 "Start task / End task" 标记，或者分析时按 persona + 时间切。 |
| A4 | **Latin square 顺序（R2）** | 🟡 | 代码里没有 persona 顺序控制。如果确认 5×5 Latin square，顺序表放进 moderator script 即可，不一定要进代码。 |
| A5 | **Server 读不了的网站** | 🟡 | Server 现在能读 YouTube transcript、Reddit、一般文章。Google Maps、Instagram、TikTok、小红书这类 JS 页面读不到 → 退到 AI knowledge → 再退到 paste。Artifact 里 desktop app browser 原本能读 Maps，这一点**变差了**。已有 snapshot 的 6 个真实链接（BAO、Chipotle、Factory、Speckled Egg、ZUTOMAYO、Morcilla）不受影响。Brief §5 写「换成代码版后限制会消失」，只对一部分网站成立。 |
| A6 | **真实链接读取没在你网络上验证** | 🟡 | 这个 workspace 连不到 YouTube / Reddit，adapter 是沿用 10/26 `share-core` 的代码，没在线测过。 |
| A7 | **Default model tier 改了** | 🟡 | Artifact 默认 Quick（全部 Haiku）；代码版默认 Default（intent 用 Haiku，card / Ask / knowledge 用 Sonnet），质量优先。`.env.local` 里 `DEFAULT_TIER=quick` 可以改回。**要你确认。** |
| A8 | **Export 不加密** | 🟡 | `npm run admin -- export` 写的是普通 JSON。Brief §11 建议「加密导出到 CMU Box」：直接存进 Box 同步文件夹，或者导出后用加密 zip。 |
| A9 | 编辑过的 AI chip 在 regenerate 后会移到后面 | ⚪ | Brief §5 的已知限制，原样保留。 |
| A10 | Moderator 设置（Study condition / Card trigger / Model）只在 developer mode 显示 | ✅ | Artifact 里所有人在 ⋯ 菜单都看得到，现在 participant 只看到 PID 和 Developer mode 开关。Developer mode 要 PIN，participant 拿到 Zoom remote control 也打不开。 |

## B. Database / 部署

| # | 内容 | 状态 | 说明 |
|---|---|---|---|
| B1 | **Supabase 还没得到 IRB 同意** | 🔴 | 你说先放 Supabase，我已经建好（core-share，schema `is4`）。但 Gail 还没回复。**Gail 同意之前不要跑真实 participant**；如果她说不行，`.env.local` 里把 `SUPABASE_URL` 清空，数据就只存在电脑本地 `./.data`（代码已支持，不用改）。 |
| B2 | Free plan 7 天没活动会自动 pause | 🟡 | Session 间隔超过一周的话，开始前先打开 `/api/health`，`db` 不是 `ok` 就去 dashboard restore。 |
| B3 | LART 还卡在 "PAUSING" | ⚪ | 这次没动它。core-share 已经 restore 成功、active。 |
| B4 | core-share 里 10/21 extension 的旧表和旧函数 | ⚪ | `public.add_mark` 等 11 个函数还对 anon 开放（advisor 有 warning），表都是空的。v4 不用它们，可以之后删掉。 |
| B5 | 你要自己做的 setup | 🔴 | `npm install` → `npm run setup`（填 Anthropic API key + moderator PIN，自动生成并注册 `SERVER_RPC_KEY`）。建议在 Anthropic Console 给 key 设 monthly spend limit。 |

## C. Study 材料（brief §13，代码以外）

| # | 内容 | 谁 | 状态 |
|---|---|---|---|
| C1 | 发 Gail 邮件（检查「已上传 v0.9」那句、FileVault、cc Brad） | Monica | 待发 |
| C2 | Protocol v0.9 + change memo | Claude | 等你说开始 |
| C3 | Consent v0.9：要写进去的新事实 —— 数据存在 Supabase（或本地）、AI 是 Anthropic Claude API、名字只在屏幕上不存、录屏会拍到屏幕上的名字（所以「去敏感化」要把录像和分析数据分开写） | Claude | 等 B1 结论 |
| C4 | Moderator script（含 Latin square 顺序表、PIN、开始前 checklist） | Claude | 等 R2 / R3 |
| C5 | Survey 题目（12 题 + UMUX-Lite + SEQ + probes） | Claude | 可以开始；和 A2 一起决定 |
| C6 | Session 用的独立 macOS 账户或干净的浏览器 profile | Monica | 🟦 |
| C7 | 查 Anthropic API 商业条款（输入不用于训练）再写进 consent | Claude | 写 consent 时做 |
| C8 | R1–R5、Trust 题改编自 Jian et al. (2000) | Monica 确认 | 待确认 |
| C9 | Content 类型（decision / experiential）事后编码的 codebook | Claude | 未开始；`card_ready.content_nature` 已自动记录 AI 的判断，可以当参考但不能代替人工编码 |
