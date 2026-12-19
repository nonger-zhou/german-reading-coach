# 开发记录（Development Log）

> 只保留近期记录；**2026-05-02 至 2026-05-19** 的全部记录（Phase 1–4、Grammar v2、词汇实验、导入与阅读页迭代等）已归档到 [`docs/archive/DEVELOPMENT_LOG_2026-05.md`](./docs/archive/DEVELOPMENT_LOG_2026-05.md)。
> 新条目加在「更新记录」最上方；单个文件超过约 60 KB 时再按月归档。

## 更新记录（按任务追加）

### 2026-11-28 — 手机选词时蓝色选区底色偏左（改成跟文字同一套坐标）

- **现象**：iPhone 上选词（如 gerät、sorgt mit），应用自己画的深蓝选区框整体向左偏约 100px，盖到前一个词上；浮层「已选：…」里的文字和加入词库用的文字是对的，只是蓝框位置不准。同时页面整体有一点横向偏移（标题 G 被切掉）。
- **原因（推断，未在真机复现）**：蓝框原先是 `position: fixed`，坐标取自文字的视口矩形；手机上页面被横向挪动时，fixed 元素和文字矩形用的不是同一套坐标，差出一个固定的位移。
- **改法**：蓝框改画在文章卡片里面（`absolute`，卡片加 `relative`），坐标 = 文字矩形 − 卡片矩形（两个矩形取自同一套坐标系，差值不受页面位移影响）。选区文字、偏移换算、加入词库 / 语法、浮层逻辑一行未动；浮层仍是 fixed，位置换算未改。
- **主要文件**：`src/components/InteractiveArticleReader.tsx`（只改选区底色的渲染位置与坐标换算）。
- **状态**：待审 PR，需 Julia 在 iPhone 上验收。`npm test` 与 `npm run build` 通过。已知：未在真机验证；浮层（添加为词汇等按钮）在手机上也可能偏左，本次未改；页面横向溢出的根源未查。
- **下一步**：验收后若仍偏，查横向溢出的元素（Julia 在电脑旁时一起做）。

### 2026-11-28 — 短文本语言识别修复：英文短邮件不再落进德语词库

- **现象**：德语标签下的词库里出现英语词 from、dear（来源是一封英文短邮件 "Dear Julia Thank you so much…"），释义还是按德语写的。
- **原因**：导入页自动识别语言（`detectArticleLanguage`，本地数虚词、**不调用 AI、不花 token**）要求虚词命中 ≥8 个才判断；短邮件命中太少返回 null，文章就按当前顶栏语言（德语）保存。
- **修复**：① 补充短文本常见、且几乎不出现在另一种语言里的虚词（dear / thank / you / hello…；danke / hallo / bitte / liebe…）；② 命中 3～7 个时也判断，但要求一边 ≥3 倍占优（≥8 个时仍是原来的 2 倍规则，5 篇德语样文与英语样文结果不变）；少于 3 个仍不判断，由用户当前选择决定。仍是纯本地计算，**零 token**。
- **清理已有数据**：新增 `scripts/fix-article-language.mjs`（`npm run db:fix-language`）。默认只预览；`-- --apply` 才写库。按同一识别规则找出语言标错的文章，并把「只出现在这些文章里」的词条 / 语法项一起移到正确语言；还在别的正常文章里出现、或目标语言已有同名条目（唯一键冲突）的一律不动并列出。判断不出（null）的文章不动。
- **主要文件**：`src/lib/language/detectArticleLanguage.ts`、`detectArticleLanguage.test.ts`（新增短英文邮件 / 短德语消息两条）、`scripts/fix-article-language.mjs`、`package.json`。
- **状态**：待审 PR。已知限制：几个词的极短文本（如 "Hallo"）仍判断不出；已被移到英语的词条保留原来的德语释义，需要时在英语词库里重新补充。
- **下一步**：合并后在本机先跑预览，核对清单再 `--apply`。

### 2026-11-27 — 选区里有已高亮词时，下面不再多出蓝框

- **完成**：用户反馈：先选了词（已高亮），再选整句加入语法，句子下方会多出几个蓝框，选区看起来像「变成了下一句」，操作浮层也被挤到更下面。原因：已高亮词旁边有 `aria-hidden` 的发音提示框（视觉上隐藏、但有布局），`range.getClientRects()` 把它们也算进选区矩形，蓝色选区覆盖层和浮层定位都用了这些矩形。现在 `getSelectionLineRects` 只取选区内「可见正文文字节点」的矩形，跳过 `aria-hidden` 内的文字。选区文字、偏移换算、加入词库 / 语法的逻辑一行未动。
- **主要文件**：`src/components/articleReader/domSelection.ts`（只改 `getSelectionLineRects`）。
- **状态**：待审 PR，未合并。`npm test`（204 条）与 `npm run build` 通过。用与阅读页相同结构的简化页面在 Chrome 里核对：整段选区的矩形由 23 个降到 10 个，多出的都是提示框。未改数据库、Supabase / Vercel 配置，未改用户可见规则，故未改帮助页、手册、README。
- **已知问题**：未在真实文章页（带登录和数据）里验证；另一个已确认的现象——从已高亮词（词汇高亮是 button）上按下开始拖选，选不出文字——本次没有改，需 Julia 确认修法。
- **下一步**：在 Vercel Preview 里复现：先选两个词，再拖选整句，看下方是否还有多余蓝框、浮层是否贴在句子下方；再决定是否处理「从高亮词上开始拖选」。

### 2026-11-26 — 界面换成「报纸」外观（纯外观，不改功能）

- **完成**：暖白纸底 + 墨黑 + 深红强调色；标题和阅读正文用衬线体（Source Serif 4）；页头加粗线 + 双线，首页由 10 张卡片改为细线分隔的列表（链接和文案不变）；圆角缩小、去掉阴影。做法是在 `globals.css` 里重定义 Tailwind 的 zinc / emerald / white 令牌，并把 `dark` 变体改为仅在 `.dark` 类下生效（因此固定浅色纸面，不再跟随系统深色）；组件逻辑一行未动。
- **主要文件**：`src/app/globals.css`、`src/app/layout.tsx`（只加字体）、`src/components/AppShell.tsx`（只改样式类）、`src/app/page.tsx`（首页排版）。
- **状态**：待审 PR，未合并。`npm test`（204）与 `npm run build` 通过。未改数据库、Supabase / Vercel 配置。
- **已知问题**：原绿色强调现为深红，与红色错误提示的色相相近（错误提示仍是红底框）；AI 词高亮由绿变为浅红，用户词琥珀、语法蓝 / 紫不变；不再有深色模式。未在真机 / 浏览器里逐页看过，需在 Vercel Preview 检查。
- **下一步**：在 Preview 看首页、演示课文、文章库、词库、复习、设置；确认阅读页高亮四种颜色能分清；满意再合并。

### 2026-11-24 — 粘贴正文里的软连字符不再让 AI 词显示「暂无高亮」

- **完成**：粘贴导入的正文常含大量软连字符（U+00AD）。以前分析把原始正文送给模型，模型把软连字符抄进 `surface_form`，阅读页却用去掉软连字符后的正文去匹配，于是对不上、卡片显示「暂无高亮」。现在用同一个 `stripInvisibleMatchChars`（BOM U+FEFF 与 U+00AD，与 `sanitizeArticlePlainForMatching` 一致）处理：送给模型的正文、`findBestTextOccurrence` 的查找串、分析结果转词条、以及「对不上」的检查。打开文章时，对还没有偏移的 AI / Mock 词，用清洗后的正文再定位一次（精确，其次大小写不敏感）；能确定才写入内存高亮，并尽力把偏移写回 `vocabulary_occurrences`（只填 `start_offset` 与 `end_offset` 都为空的行，不覆盖已有偏移，不调用 AI，不挡住阅读）。OCR / 粘贴多出来的空格（如「Labor partnerin」）仍按原样比对，对不上继续「暂无高亮」。打开、刷新、返回仍不自动分析（PRD 3.14）。
- **主要文件**：`src/lib/articleReadingModel.ts`（及 `articleReadingModel.invisibleChars.test.ts`）、`src/lib/articleAnalysis/convertAnalysisToArticleItems.ts`、`src/lib/articleAnalysis/repairSurfaceForms.ts`、`src/app/api/analyze-article/route.ts`、`src/lib/supabase/vocabulary.ts`、`src/app/articles/[id]/page.tsx`、`src/app/help/page.tsx`、`docs/USER_MANUAL.md`、`docs/PRD.md`、`README.md`、`PROJECT_STATUS.md`。
- **状态**：待审 PR，未合并。未改数据库结构，未跑迁移，未改 Supabase / Vercel 配置。`npx tsc --noEmit` 通过；`npm test` 204 条通过；改动文件 `eslint` 无报错；`npm run build` 通过。
- **已知问题**：已经写上的错误偏移不会自动改掉。同一词在文中出现多次时，缺偏移的行会各分到一处确定位置；多出来的重复高亮仍只在当次阅读里补，不新增数据库行。本环境没有登录账号，未能在真实粘贴文章上点开核对高亮。
- **下一步**：在 Vercel Preview 打开一篇以前显示「暂无高亮」的粘贴文章，确认词被标上，刷新后偏移还在；再确认「Labor partnerin」这类多空格词仍然不乱高亮。

### 2026-11-24 — 阅读页返回后仍停在刚才打开的词

- **完成**：点开词汇或语法后，去外部 AI（或只复制 Prompt 再切走）再回来，详情、列表滚动和移动端抽屉还在。切回标签页、从 bfcache 恢复时仍会重新拉取本篇词汇/语法并更新右侧列表，但不再因此递增 `asideSnapshotVersion`、不再重挂 `InteractiveArticleReader`。只有分析刚写入新词，或开发用 Mock 换了一批数据，才重挂阅读器。当前选中项会 `history.replaceState` 到 `?focus=vocab|grammar&vocabItemId|grammarItemId&occurrenceId`（优先数据库 id，与总库来源链接相同），关掉详情时清掉；整页重载（例如 iOS 丢掉标签页）会按地址栏重新打开。外部 AI 按钮与全文翻译外链改为先 `window.open`、再写剪贴板，复制失败时若网站已打开会说明。打开、刷新、返回仍不自动调用 AI（PRD 3.14）。
- **主要文件**：`src/app/articles/[id]/page.tsx`、`src/components/InteractiveArticleReader.tsx`、`src/lib/articleReading/reconcileAsideItems.ts`、`src/lib/articleReading/readerFocusUrl.ts`、`src/lib/externalTranslationLinks.ts`、`docs/PRD.md`、`docs/USER_MANUAL.md`、`src/app/help/page.tsx`、`PROJECT_STATUS.md`。
- **状态**：待审 PR，未合并。未改 Supabase / Vercel 配置。`npx tsc --noEmit`、`npm test`（190）与 `npm run build` 通过。本次改动的文件 `eslint` 无报错；全库 `npm run lint` 仍是原有的脚本 `require` 与文章库/仪表盘依赖提示。本机用 `/articles/mock` 点了「Maßnahmen」：地址栏变成 `?focus=vocab&vocabItemId=…`，`history.length` 不变；点 ChatGPT 新开标签，关掉后详情还在；窄屏点「关闭」后查询参数被清掉。真实文章页的「切回标签不重挂」和 iPhone 丢页恢复未在本环境登录验证。
- **已知问题**：分析完成时仍会重挂阅读器（为了立刻换上新词）；地址栏里若已记下当前词，重挂后会按地址栏再打开。语法 Tab 上没有选中项时，地址栏会清掉词汇焦点，切回词汇 Tab 会再写上。
- **下一步**：用 iPhone 实机走一遍：点词 → ChatGPT → 返回，抽屉还在；把标签页丢掉再打开同一地址，词还在；复制被拒绝时网站仍打开并有失败提示。

### 2026-11-24 — 分析完成即自动写入本篇词汇与阅读问题

- **完成**：阅读页仍须手动点「AI 分析本文」（打开、导入、刷新都不自动分析）。分析成功后立刻走原来的保存：词汇写入 `vocabulary_*`（`source = ai`，不传 `reactivateIfMastered`，不改已掌握 / 暂忽略），阅读问题写入 `articles.reading_questions`，然后刷新右侧列表。去掉左侧 AI 预览卡、「查看 AI 预览」、「有预览，尚未保存」和「保存 AI 词汇与阅读问题」。重新分析仍先弹出费用确认；这次没再推荐的旧词不删除。写入只成功一部分时，按钮旁说明写上了几个，并可「重试保存」（用内存里的上次结果，不再调用 AI）。分析或写入失败会在按钮附近显示，并滚进视口。右侧列表原本就有「删除」，AI 词和手动词走同一条 occurrence 删除，未另做一套。
- **主要文件**：`src/app/articles/[id]/page.tsx`、`src/lib/articleAnalysis/analysisSaveOutcome.ts`（及测试）、`src/lib/supabase/vocabulary.ts`（注释）、`docs/PRD.md`、`docs/USER_MANUAL.md`、`src/app/help/page.tsx`、`README.md`、`PROJECT_STATUS.md`。
- **状态**：待审 PR，未合并，未改 Supabase / Vercel 配置。`npx tsc --noEmit`、`npm test`（162）与 `npm run build` 通过。本次改动的文件 `eslint` 无报错；全库 `npm run lint` 仍是原有的脚本 `require` 与文章库/仪表盘依赖提示。
- **已知问题**：整文分析仍不写语法、不写摘要（与改前的保存范围一致）。重试保存会把这次结果里的词再写一遍，已有状态不被覆盖。
- **下一步**：在 Vercel Preview 用手机走一遍：分析 → 右侧出词且不用点保存 → 删除一词 → 重新分析（确认框，旧词还在）。

### 2026-11-24 — 导入页标题可留空，保存错误贴在按钮旁

- **完成**：`/import` 不再因为标题为空而拦住保存。截图 / 拍照没有原标题时，读图提示词改为用文章语言写一句短摘要标题（`title_kind = summary`），真标题仍逐字照抄。粘贴、链接、以及截图仍返回空标题时，保存当场用正文第一句或约前 10 个词生成标题（最长 80 字，超出加 …），最后才是「未命名文章」（`src/lib/text/deriveTitle.ts`）。正文为空、保存失败等提示仍留在页顶，并在「保存文章」按钮旁再显示一份，出现时 `scrollIntoView({ behavior: "smooth" })`，手机上不用滚回顶部。
- **主要文件**：`src/lib/text/deriveTitle.ts`（+ 测试）、`src/lib/import/imageImport.ts`（+ 测试）、`src/app/import/page.tsx`、`src/app/help/page.tsx`、`docs/PRD.md`（§1.4.3、Phase 2.3）、`docs/USER_MANUAL.md` §1.4、`docs/DATABASE.md`、`README.md`、`PROJECT_STATUS.md`。
- **状态**：未改数据库（`articles.title` 本来可空），未改 Supabase / Vercel 配置。未改 PR #9 的 `feat/iphone-share-clip`。
- **已知问题**：iPhone 分享分支保存标题仍是 `candidate.title || 网址主机名 || "未命名文章"`，两边都合并后应改为先用 `deriveTitle`（正文第一句优先于主机名）。
- **验证**：`npm test` 168 条通过；改动文件 `eslint` 无新问题；`tsc --noEmit` 与 `npm run build` 通过。全仓库 `npm run lint` 仍有既有错误（scripts 的 `require()`、文章库/仪表盘 memo、实验目录警告），与本次无关。本环境没有 Supabase 登录，未能在手机上点保存做实机验证。
- **下一步**：在 Vercel Preview 用手机验证：无标题截图能保存出自动标题；正文为空时，错误出现在保存按钮旁边。

### 2026-11-21 — 文档：更正「推荐词按重要程度排序」的说法（仅文档与帮助页文案）

**原因**：核对代码发现，整文分析虽让 AI 按重要程度输出（`selectVocabulary.ts`），但阅读页词汇列表（学习中 / 已掌握 / 暂忽略）实际按词在文章中的出现先后排列（`sortArticleVocabItemsByReadingOrder`），用户看不到重要程度排序；帮助页与手册的说法与界面不符。
**本次完成**：`src/app/help/page.tsx` 删去「按重要程度排序；时间紧时看前面一部分即可」，改为说明列表按文中出现先后排列；`docs/USER_MANUAL.md` §7.2 删去「按重要程度排序（最关键的在前）」。未改任何功能与代码逻辑。
**同步**：`docs/PRD.md` 第 951 行改为「整文分析时要求 AI 按重要程度输出，但阅读页列表按文中出现先后排列」。维护者决定程序不改，`selectVocabulary.ts` 提示词保持不变。
**验证**：同步线上最新代码后，在项目的临时副本中 `npm test`（157 条）/ `npm run build` 通过。
**已知问题**：无新增。
**下一步**：如需真正按重要程度展示，要另开任务改阅读页排序。
### 2026-11-21 — 正式地址改为 reading.nonger.com

- **完成**：正式地址改为 nonger.com 的子域名 `reading.nonger.com`（Cloudflare DNS CNAME → Vercel，灰云）；旧地址 `german-reading-coach.vercel.app` 继续可用。Chrome 插件 0.1.7 改为打开新地址的导入页（旧地址仍能接收草稿）；注册通知触发器 URL 改为新地址（须在 Supabase 重跑 011 的函数部分）。
- **主要文件**：`browser-extension/chrome-mv3/manifest.json`、`background.js`、`supabase/fixes/011_signup_notify.sql`、`README.md`、`docs/DEPLOY_VERCEL.md`、`docs/DATABASE.md` §10.8、`PROJECT_STATUS.md`。
- **状态**：代码已改；域名需维护者在 Vercel / Cloudflare / Supabase 后台配置。
- **已知问题**：浏览器本地设置和登录状态按网址分开，新地址需重新登录、重新选一次学习语言。
- **下一步**：确认新地址稳定后，可考虑让旧地址自动跳转。

### 2026-10-15 — 截图 / 拍照导入（PR #8，已上线，PRD §1.4.3 A）

- **完成**：导入页新增第三种方式「截图 / 拍照」：一次最多 10 张（手机可直接拍照），浏览器先压缩（宽 ≤1280 px；长截图按 2000 px 切块并重叠），再由 `POST /api/import-image` 调 OpenAI 视觉模型逐字转写正文（去掉昵称、互动数、按钮、广告、他人评论；多图去重叠；不翻译不改写）。结果填入「正文」，标题 / 来源平台为空时自动填，语言为德 / 英时自动切换；用户核对后照常保存。原图不保存、不写日志。
- **主要文件**：`src/lib/import/imageImport.ts`（常量、提示词、schema、校验、切块规划，+ 测试）、`src/lib/import/compressImageForImport.ts`、`src/app/api/import-image/route.ts`、`src/app/import/page.tsx`、`/help`、`docs/USER_MANUAL.md` §1.4、`docs/PRD.md` §1.4.3、`README.md`、`.env.example`。
- **状态**：代码完成，单元测试 / build 通过；维护者已用真实截图在 Preview 验证，已上线（PR #8）。不影响现有粘贴 / 链接 / 插件导入。
- **已知问题**：§1.4.3 第 7 条（短内容只推词、不生成阅读问题）未做；读图实际效果（串帖、评论区识别）尚未用真实截图验证。
- **下一步**：维护者用 X / Facebook 截图与报纸照片在 Preview 测试；之后再做短内容规则、插件识别 X / Facebook / YouTube 文稿（§1.4.3 C/D）。
### 2026-10-15 — 英语空间不再显示德语占位句（PR #7，已上线）

- **完成**：英语词条 / 语法还没补充简明解释时，总词库、语法库显示「（英文释义待补充）/（英文解释待补充）」，复习卡背面不显示占位句（阅读页原本已这样处理）。只改显示，数据库内容不变；德语空间照旧显示 "Wird später ergänzt."。
- **主要文件**：`src/components/articleReader/learningItemHelpers.tsx`（`simpleExplanationForDisplay`，+ 测试）、`src/app/vocabulary/page.tsx`、`src/app/grammar/page.tsx`、`src/app/review/page.tsx`。
- **状态**：已上线（PR #7）。
- **已知问题**：无。
- **下一步**：截图导入。
### 2026-10-15 — 复习进度存入数据库（PR #6，已上线）

- **完成**：复习排期从浏览器 localStorage 改存新表 `vocabulary_review_progress`（迁移 `supabase/fixes/012_review_progress.sql`），换设备也能接着复习。未执行 012 时自动退回本地存储，行为与之前完全一样；执行后首次打开复习页，把本浏览器已有排期（德语、英语各自）自动搬入数据库并清掉本机副本。每次「记住了 / 还不熟」只写一行；「已掌握」删除该行。
- **主要文件**：`supabase/fixes/012_review_progress.sql`、`supabase/schema.sql`、`src/lib/supabase/reviewProgress.ts`（+ 测试）、`src/lib/review/reviewQueue.ts`（`clearReviewState`）、`src/app/review/page.tsx`、`/help`、`docs/USER_MANUAL.md`、`docs/PRD.md` §5.0、`docs/DATABASE.md` §10.9、`README.md`。
- **状态**：已上线（PR #6）；须在 Supabase 执行 012 才会改存数据库，未执行时照旧存浏览器。未改其他页面；单独建表，不碰 `vocabulary_items`（避免 updated_at 变动影响词库时间分组）。
- **已知问题**：本机排期搬入时若同一个词在数据库里已有记录，以数据库为准。
- **下一步**：英语词库占位句；截图导入。

### 2026-10-15 — AI 词形对不上原文时自动修正（德语 / 英语，PR #5，已上线）

**原因**：维护者测试德语长文时出现「das Verbrechen、die Tradition、die Rüstungsindustrie 未在原文精确匹配」——AI 给名词多加了冠词，原文是 Verbrechen / der Tradition 等；上一次的大小写回退覆盖不到。
**本次完成**：新增 `src/lib/articleAnalysis/repairSurfaceForms.ts`，在 `/api/analyze-article` 拿到 AI 结果后（含长文其余各段）对**原文里找不到**的词条修正 `surface_form`：先去掉开头冠词 / to / the / a 再找；再原样找（单词整词匹配、短语子串，均先精确后不区分大小写）；最后单词允许原文词尾多 0–3 个字母（Tradition → Traditionen、concede → conceded），整词匹配，不会匹配进长词内部（Traditionsverein）。仍找不到才保留原样并提示。能精确匹配的词条完全不变。测试 5 条；`docs/USER_MANUAL.md` §9.2 说明。
**验证**：`npm test` / `npm run build` 通过。

### 2026-10-15 — 手动添加词汇 / 语法后自动生成 AI 解释（PR #5，已上线）

**原因**：维护者反馈：添加单词后还要再点「补充 AI 解释」很麻烦。
**本次完成**
- `InteractiveArticleReader.tsx`：手动添加（拖选浮层、右侧表单，词汇与语法共 5 处保存点）保存成功后，把条目放入自动补充队列；队列一次只跑一个，复用原有 `handleEnrichVocabForItem` / `handleEnrichGrammarForItem`（其内部判断已保证只对缺解释的手动条目调用，已有完整解释的跳过）。失败时与原来一样显示错误与「补充 AI 解释」按钮。只有自动触发的生成，在「AI 解释生成中…」后显示「（添加后自动生成，可在设置中关闭）」。
- 新增 `src/lib/settings/autoEnrich.ts`：开关读写（默认开，localStorage，读写失败按开处理）与去重入队；`autoEnrich.test.ts` 4 条测试。
- 设置页新增「添加后自动生成 AI 解释」开关。
- 规则更新：PRD §1.4.1 Phase 3.14、§13.6；`/help`；`docs/USER_MANUAL.md` §6.2。
**影响面**：只在手动添加保存成功后多一次补充解释调用；刷新、切换 Tab、重新打开文章仍不会自动调用 AI；拖选 / 点词 / 高亮逻辑未改。
**验证**：`npm test`（136）/ `npm run build` 通过。

### 2026-10-15 — 新用户注册邮件通知（PR #4，已上线）

- **完成**：有人注册时自动发邮件给站长。Supabase 触发器（pg_net，异步）→ `POST /api/hooks/new-user`（校验 `x-webhook-secret`）→ Resend 发信（收件人、密钥均为环境变量）。邮件含注册邮箱、瑞士时间、注册方式、用户 ID 与 Supabase 用户页链接。
- **主要文件**：`src/lib/notify/signupNotification.ts`（+ 测试）、`src/app/api/hooks/new-user/route.ts`、`supabase/fixes/011_signup_notify.sql`、`.env.example`、`README.md`、`docs/DATABASE.md` §10.8、`docs/DEPLOY_VERCEL.md`。
- **状态**：已上线（PR #4）。Vercel Production 变量已配置，`011` 已在 Supabase 执行，测试邮件已送达。不改任何页面，德语/英语学习功能不受影响。
- **已知问题**：未验证域名时 Resend 只能发到注册邮箱，发件人为 `onboarding@resend.dev`，可能进垃圾箱。
- **下一步**：以后有自有域名时在 Resend 验证域名并设 `SIGNUP_NOTIFY_FROM`。

### 2026-10-15 — 文档：备忘补充欧美市场与竞品

**本次完成**：`docs/BUSINESS_AND_CHINA_NOTES.md` 新增 §6「欧美市场与竞品」（LingQ、Readlang、Language Reactor、Readle 等定价与功能；我们的差异；英语界面给英语母语者学德语暂不建议作为第一步；先用自有渠道低成本验证付费意愿），结论表与重新启动顺序同步更新。
**验证**：`npm test` / `npm run build` 通过（文档改动）。

### 2026-10-15 — 文档：改名、商业化与中国用户讨论备忘（暂不执行）

**本次完成**：新增 `docs/BUSINESS_AND_CHINA_NOTES.md`，记录当日讨论与查证事实：改名（中文名「读报学外语」待人工查重；英文名查重表，Reading Coach / Read Native 等不可用，候选 GlossRead / Newsling / Readmint）、改名与换域名要改的地方（插件写死网址、Supabase 回调 URL）、卖什么形态（网页 / App / 插件上架 / Claude skill）、AI 费用（用户自带 OpenAI 密钥对中国用户不可行，倾向我们承担按订阅收费，先算单价）、中国大陆可访问性（vercel.app 可能被屏蔽、浏览器直连 Supabase）与 A/B/C 方案、国内部署合规与 CloudBase 成本、迁移工作量、「同一套代码两种部署」原则、重新启动时的顺序。`docs/PRD.md` §1.3 加链接；`PROJECT_STATUS.md` Backlog 加该条与 4 条优化建议（复习进度存数据库、`.gitattributes`、英语推荐可观察性、总词库德语占位句）。
**当前状态**：维护者决定暂不做商业化与改名。
**验证**：`npm test` / `npm run build` 通过（文档改动）。

### 2026-10-15 — 英语学习功能上线（PR #3 合并）

**本次完成**：维护者在 Preview 上验收（德语文章 / 词库 / 高亮 / 复习与正式版一致；英语导入、分析、高亮正常）后，PR #3 合并到 `main`，Vercel Production 部署成功。迁移 `010` 已于当日执行（已有数据：文章 109、词条 1157、语法项 93，全部为 de）；Vercel Preview 已配置 `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY`（Config 类型，仅 Preview）与 `OPENAI_API_KEY`。
**用户需做**：Chrome `chrome://extensions/` 重新加载插件（0.1.6）。
**已知问题**：英语分界线为初始标定；总词库列表中未补充解释的英语手动词条显示德语占位句。
**下一步**：观察英语推荐数量；之后按 PRD §1.4.3 另开分支做截图 / 拍照导入。

### 2026-10-15 — 高亮大小写回退 + 网页按钮行自动清理（德语 / 英语，分支 `feat/english-language`）

**原因**：Preview 测试英语文章时，AI 推荐的 swarms 没有高亮（原文为引号开头的 “Swarms”，大小写不一致）；手动粘贴的 swissinfo 英文页带入 Listen to the article、Save、Share、发布时间、阅读时长等按钮行。
**本次完成**
- `findBestTextOccurrence`（`src/lib/articleReadingModel.ts`）：完全匹配失败时再按不区分大小写匹配（复用已有 `findAllCaseInsensitiveSubstringRanges`，长度会变的字符不回退）。只在原来返回「找不到」时生效，原来能匹配的结果不变；德语、英语都受益（AI 预览定位、未定位提示、保存时 occurrence 定位、拖选映射兜底）。
- `cleanArticleText`：整行完全是网页按钮 / 元信息时删除——英语（Listen to the article、Toggle language selector、Save、Share、Print、Read more、Advertisement、This content was published on…、「9 minutes」）与德语（Artikel anhören、Vorlesen、Speichern、Merken、Drucken、Link kopieren、Lesezeit / 「4 Minuten」、Dieser Inhalt wurde am …）。整行锚定匹配，正文中含 bemerken / drucken / speichern 的句子不受影响（有测试）。
- 测试：+4 条（共 132），德语选词快照不变。
- `docs/USER_MANUAL.md` §1.4、§9.2 补充说明。
**影响面**：德语导入清理多删上述按钮行；德语高亮可能比以前多（以前因大小写不一致而「暂无高亮」的词）。
**验证**：`npm test`（132）/ `npm run build` 通过。

### 2026-10-15 — PRD：社交媒体与手机导入（文档，待开发）

**本次完成**：`docs/PRD.md` 新增 **§1.4.3**（讨论确定的需求，尚未开发）：截图 / 拍照导入（AI 读图、去界面与评论、多图拼接、用户核对、不存原图、张数上限、短内容不出阅读问题）；费用说明（API 每张不到 1 美分，订阅额度不能被第三方软件调用，零费用手动路径）；手机分享菜单（安卓 PWA；iPhone 为系统限制，用快捷指令）；X / Facebook（截图 + 插件平台规则）；YouTube 文稿（插件读已展开文稿面板，不做服务端抓字幕）；过渡办法与开发顺序。§1.4.2「后期（手机端）」与 P3 处加指引。
**主要文件**：`docs/PRD.md`。
**当前状态**：仅文档；英语功能仍在 PR #3 等待迁移与验收。
**下一步**：英语合并后另开分支，先做截图 / 拍照导入。
### 2026-10-15 — 英语扩展 · 第 6 步：文档（分支 `feat/english-language`）

**本次完成**
- **`docs/PRD.md`**：§1.0 目标用户含英语；§1.5 标为已实现，新增 **§1.5.7 英语版实现规则**（两个独立学习空间、已有数据归德语、导入识别、阅读页按文章语言、推荐与复习按语言隔离、中文 + 简明英文释义、水平分开保存）；§1.5.4 数据库已实现；§9 页面表加顶栏切换与设置页按语言保存；§13.6 英语选词与分界线。
- **软件内 `/help`**：新增「德语与英语」一节；「阅读水平怎么选」加英语对照表；推荐、复习说明按语言更新。
- **`docs/USER_MANUAL.md`**：新增 §0 德语与英语；§4.4 英语对照表标为可用；§9.2 英语选词规则与分界线；§10.5 复习按语言。
- **`README.md`**、**`PROJECT_STATUS.md`**、`browser-extension/chrome-mv3/README.md`、`docs/DATABASE.md` §10.7（第 1 步已更新）。

**当前状态**：英语功能 6 步全部完成于分支 `feat/english-language`，未合并。
**合并前步骤**：① Supabase SQL Editor 执行 `supabase/fixes/010_multilanguage.sql` 并运行文件末尾的检查语句；② Vercel 给 Preview 配好 `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY`（`OPENAI_API_KEY` 已启用 Preview）；③ 在 PR 的 Preview 链接上验收德语与英语；④ 合并到 `main`；⑤ Chrome 重新加载插件。
**已知问题**：英语分界线为初始标定；总词库列表里未补充解释的英语手动词条仍显示德语占位句；产品名暂不改。
**验证**：`npm test` / `npm run build` 通过。

### 2026-10-15 — 英语扩展 · 第 5 步：Chrome 插件 0.1.6（分支 `feat/english-language`）

**本次完成**
- 插件读取网页 `<html lang>` 并作为 `pageLanguage` 传给导入页；导入页把它当作文章语言提示（随后按正文自动识别，识别得出时以正文为准；用户手动选过则不改）。
- 仅在 `lang` 以 `en` 开头的页面启用：跳过 Advertisement / Sign up / Share / Read more 等按钮文字与 `By …` 署名行；遇到 Related / Read more / Most read / You may also like 等（含 h2 / h3 小标题）停止；累计 800 字后遇到 Sign up / Subscribe / Comments 停止。
- 版本 0.1.5 → 0.1.6，描述改为支持德语或英语文章。
- **回归验证**：用 Playwright 在同一德语测试页（`src/lib/import/fixtures/nationalmuseum-like.html`）分别运行旧版与新版提取函数，结果逐字段相同（仅多出 `pageLanguage`）；英语测试页新版不再带入 Related 之后的推荐段。

**主要文件**：`browser-extension/chrome-mv3/{background.js,manifest.json,README.md}`、`src/app/import/page.tsx`。
**注意**：需在 `chrome://extensions/` 重新加载插件才生效。
**下一步**：第 6 步 —— PRD / 使用说明 / `/help` / README / DATABASE 文档。

### 2026-10-15 — 英语扩展 · 第 4 步：界面（分支 `feat/english-language`）

**本次完成**
- **顶栏「德语 / 英语」切换**（`LearningLanguageSwitch.tsx`，挂在 `AppShell` 标题旁）：写入 `profiles.target_language`，本机缓存首屏；文章库、仪表盘、词库、语法库、复习只显示当前语言，英语时页面标题加「· 英语」。默认德语，德语用户除多出切换外无变化。
- **导入页**：新增「文章语言」单选，默认跟随顶栏；正文明显是另一种语言时自动切换并提示（`detectArticleLanguage.ts`，按两种语言独有的高频虚词计数，太短 / 难分时不动）；用户手动选过就不再自动改。英语显示 **`EnglishLevelSelect`**（含国内考试对照表，PRD §1.5.3 要求）；保存时写入 `articles.language`，若与顶栏不同则顶栏随之切换。
- **设置页**：阅读水平按顶栏语言分别保存（德语 = 原 `self_selected_level`，英语 = `self_selected_level_en`）；英语时多一个「测试英语发音」。
- **阅读页**（按文章语言，不受顶栏影响）：发音用 en-US（`ContentLanguageProvider` + `PronunciationButton` 缺省读上下文语言，无 Provider 时仍为德语）；英语文章不显示「名词性」；外部深入解释与全文翻译 Prompt 用英语版（`englishExternalPrompts.ts`）；语法表单占位符、文章信息里标「语言：英语」；英语未补充时不显示德语占位句 "Wird später ergänzt."。
- **复习页**：英语时用英语发音与文案。
- **发音**：`pickVoiceForLang` 按语言选 voice，德语（de-DE）选择逻辑与以前逐条相同。
- 词性标签补充 phrasal_verb / idiom / preposition_pattern（德语不产出这些词性）。
- 首页 / 页脚文案改为「德语 / 英语」。
- **测试**：`detectArticleLanguage.test.ts`（5 篇德语样文全部识别为德语，英语样文识别为英语）。

**主要文件**：`src/components/{LearningLanguageSwitch,EnglishLevelSelect,AppShell,PronunciationButton,InteractiveArticleReader,FullArticleTranslationExternal}.tsx`、`src/lib/language/{ContentLanguageContext.tsx,detectArticleLanguage.ts,englishExternalPrompts.ts}`、`src/lib/speech.ts`、`src/app/{import,settings,review,vocabulary,grammar,articles,dashboard}/page.tsx`、`src/app/articles/[id]/page.tsx`、`src/app/page.tsx`。
**已知问题**：总词库 / 语法库列表里，未补充解释的英语手动词条仍显示德语占位句；产品名仍为 German Reading Coach（按约定暂不改）。
**下一步**：第 5 步 —— Chrome 插件（传页面语言、英语网站噪音过滤）；第 6 步 —— PRD / 手册 / `/help` / README。
**验证**：`npm test`（128）/ `npm run build` 通过；本地 `next start` + Playwright 截图确认顶栏切换在桌面与手机宽度正常。

### 2026-10-15 — 英语扩展 · 第 3 步：英语提示词（分支 `feat/english-language`）

**本次完成**（`src/lib/articleAnalysis/englishPrompts.ts`，德语提示词文件未改，仅给一个共用段落加了 `export`）
- **整文分析**：英语文章用 `SYSTEM_PROMPT_VOCAB_FIRST_EN`：中文释义 + **简明英文释义**（learner's dictionary 风格，存入原 `simple_de_explanation` 字段），名词性恒为 `na`；覆盖单词、phrasal verbs、搭配、习语、介词搭配、学术 / 新闻词与语体；仍然 3 条中文阅读问题、用户词汇画像优先。英语不走旧版整文语法分析（`ENABLE_AUTO_GRAMMAR_ANALYSIS` 只对德语生效）。
- **补充 AI 解释（词汇）**：`VOCAB_ENRICH_SYSTEM_PROMPT_EN`（原形、短语动词完整形式、中文 + 简明英文）。
- **补充 AI 解释（语法）**：英语语法类型枚举（时与体、被动、条件句、关系从句、间接引语、情态、动名词 / 不定式、分词短语、倒装、强调句、虚拟、短语动词句型、介词搭配等）与同字段结构的 `GRAMMAR_ENRICHMENT_JSON_SCHEMA_EN`；`name_de` 存英文术语、`explanation_de_simple` 存简明英文。
- **拖选「解释语法」**：`GRAMMAR_EXPLAIN_SELECTION_SYSTEM_PROMPT_EN`（结构、时态语态语气、搭配、难点、理解顺序）。
- 三个 API 都用 `resolveArticleLanguage` 从数据库取文章语言（读不到时回落德语，德语路径与以前一致）。
- **测试** `englishPrompts.test.ts`：英语提示词要点、英语语法 schema 与德语字段一致；**德语提示词快照**（与 `main` 上原文逐字一致）。

**主要文件**：`src/lib/articleAnalysis/englishPrompts.ts`、`src/app/api/{analyze-article,enrich-vocabulary,enrich-grammar,explain-grammar-selection}/route.ts`。
**已知问题**：界面上的字段名（「简单德语解释」等）、外部深入解释与全文翻译 Prompt 仍是德语措辞（第 4 步按文章语言切换）。
**下一步**：第 4 步 —— 顶栏语言切换、导入页语言识别、英语水平选择（含对照表）、阅读页 / 词库 / 复习的英语文案与英语发音。
**验证**：`npm test`（125）/ `npm run build` 通过。

### 2026-10-15 — 英语扩展 · 第 2 步：语言配置层与英语选词引擎（分支 `feat/english-language`）

**本次完成**
- **德语回归护栏（先做）**：`germanRegression.test.ts` 用**改动前**的选词代码对 5 篇德语样文 × A2/B1/B2/C1 生成快照（候选词、分界线、提示词附录、过滤结果），单独提交；之后的重构跑完快照**逐字节一致**。
- **语言配置层** `src/lib/vocabSelection/lexicon.ts`：选词规则不变，按语言区分的只有分词、词频、词形还原、专名判断、提示词示例与等级分界线。
  - `germanLexicon.ts`：德语实现**原样**从 `articleCandidates.ts` 移来（未改一行），分界线常量移入并由 `userVocabProfile.ts` 再导出。
  - `articleCandidates.ts` / `userVocabProfile.ts` / `selectVocabulary.ts` 改为通过画像上的 `lexicon` 调用，缺省德语。
- **英语** `englishLexicon.ts`：
  - 词频表 `englishFrequencyData.ts`（8 万词形，OpenSubtitles + 英文维基，与德语同法；脚本 `scripts/build-english-frequency.py`），只在分析英语文章时按需加载（`lexicons.ts`），不进浏览器包、德语请求不加载。
  - 词形还原：-s/-es/-ies/-ves、-ed/-ied、不规则表（went、children、better…）、英美拼写（colour、organise、centre、travelled）、所有格 's；-ing / -er / -est 只有在词表里有「兄弟形式」（borrowing↔borrowed、bigger↔biggest）时才还原，避免 herring→herr、banner→ban、lager→lag。
  - 连字符复合词（long-term）按最少见部分计，各部分都认识就不算生词。
  - 专名：全大写缩写；或首字母大写、文中从未小写出现，且在句中大写出现过或不在词表里（Starmer）。句首大写但别处小写的普通词不算。
  - 分界线（按 PRD §1.5.3 词汇量、用代表词实测标定）：A1 2 500、A2 5 000、B1 8 000、B2 13 000、C1 25 000、C2 40 000。
  - 比对键：去掉 to / the / a / an 与 sth / sb 占位（"to carry out" = "carry out"）。
- **整文分析**按文章语言加载对应 lexicon（`loadLexicon`），分段合并去重也按该语言。
- **测试**：`englishSelection.test.ts`（13 条）+ 德语快照（1 条）；共 120 条通过。

**主要文件**：`src/lib/vocabSelection/{lexicon,germanLexicon,englishLexicon,englishFrequencyData,lexicons,articleCandidates,userVocabProfile,selectVocabulary}.ts`、`scripts/build-english-frequency.py`、`scripts/fixtures/en-news-article.txt`（自写英语样文）、`src/app/api/analyze-article/route.ts`。
**影响面**：德语选词结果由快照证明不变。
**已知问题**：英语文章目前仍使用德语提示词与 JSON 结构（第 3 步改）；英语分界线为初始标定，需真实使用后观察。
**下一步**：第 3 步 —— 英语提示词（整文分析、补充解释、按需语法）与「中文 + 简明英文」释义。
**验证**：`npm test`（120）/ `npm run build` 通过。

### 2026-10-15 — 英语扩展 · 第 1 步：语言字段与数据隔离（分支 `feat/english-language`，界面无变化）

**背景**：按 PRD §1.5 增加英语学习，德语、英语为两个独立学习空间（顶栏切换，文章库 / 词库 / 语法库 / 复习 / AI 推荐 / 水平设置都只针对当前语言），德语现有功能与数据不受影响。整体方案分 6 步，本条为第 1 步。

**本次完成**
- **迁移 `supabase/fixes/010_multilanguage.sql`**（须在 Supabase SQL Editor 执行，**先迁移、再部署**）：`articles` / `vocabulary_items` / `grammar_items` 增加 `language`（`de`/`en`，默认 `de`，已有数据全部为德语）；词库、语法库唯一键加入 `language`（德语 "die" 与英语 "die" 为两条词条）；`profiles` 增加 `target_language`（默认 `de`）与 `self_selected_level_en`。只加列、放宽唯一键，可重复执行。`schema.sql` 同步。
- **`src/lib/language/learningLanguage.ts`**：语言类型、默认德语、标签与 locale。**`useLearningLanguage.ts`**：当前学习语言（真相源 `profiles.target_language`，本机缓存首屏），尚无切换入口，所有人仍为德语。
- **读写全部带语言**：整文分析读取词库画像（已掌握 / 学习中 / 自适应分界线）与语法过滤**只读文章语言**（语言以数据库中的文章为准）；保存词汇 / 语法时按 (语言, 词) 查重与插入；补充解释时的词性冲突检查限定同语言；新文章写入 `language`（默认德语）。
- **列表按语言过滤**：仪表盘（最近文章与三项统计）、文章库、词库、语法库、复习。
- **复习排期按语言分开存**：德语沿用原 key `grc.review.v1.<userId>`（已有进度不丢）；英语用 `grc.review.v1.en.<userId>`。必须分开：复习时会清掉不在本次词表里的记录，共用 key 会导致英语复习清空德语进度。
- **测试 `src/lib/language/languageIsolation.test.ts`（10 条）**：默认德语；画像 / 已掌握键 / 语法过滤按语言查询；文章语言以库为准；英语 "die" 不并入德语词条；不传语言时保存路径仍为德语；复习 key 德语不变、英语复习不影响德语进度。

**主要文件**：`supabase/fixes/010_multilanguage.sql`、`supabase/schema.sql`、`src/lib/language/*`、`src/lib/supabase/{vocabulary,grammar,articles}.ts`、`src/lib/review/reviewQueue.ts`、`src/app/api/analyze-article/route.ts`、`src/app/{dashboard,articles,vocabulary,grammar,review}/page.tsx`、`src/app/articles/[id]/page.tsx`、`src/components/InteractiveArticleReader.tsx`（仅新增 `persistLanguage` 属性并传给保存函数）。

**影响面 / 德语回归**：德语路径只多了 `language = 'de'` 过滤与写入，选词、提示词、阅读交互未改；原有 96 条测试全部通过。
**当前状态**：未合并到 `main`；**迁移执行前，本分支代码不能上线**（查询 `language` 列会失败）。
**已知问题**：沙箱无法访问 Google Fonts，本地 build 时临时去掉字体加载验证（未提交）；Vercel 构建不受影响。
**下一步**：第 2 步 —— 语言配置层、英语词频表与英语选词引擎。
**验证**：`npm test`（106）/ `npm run build` 通过。

### 2026-10-15 — 阅读水平怎么选（对照表）

**本次完成**
- **`docs/USER_MANUAL.md` §4.4**：德语（歌德 / telc / ÖSD / TestDaF / DSH / 无证书自评）与英语（高考、四六级、考研、专四专八、雅思、托福 → 词汇量 → CEFR）对照表；说明词汇量比等级更重要、可按词汇量测试结果选、系统会自动校准。
- **软件内 `/help`** 新增「阅读水平怎么选」（德语对照表）；**设置页 / 导入页**的水平选择提示后加「不知道选哪个？看对照表 →」（`GermanLevelSelect.tsx`）。
- **`docs/PRD.md` §1.5.3**：写入英语对照表，并规定英语功能上线时须在水平选择处与 `/help` 展示该表；英语词频分界线须按词汇量另行标定。
**验证**：`npm test` / `npm run build` 通过。

### 2026-10-15 — 软件内使用说明 `/help`

**原因**：推荐规则、状态含义、长文、复习等此前只写在仓库文档里，使用者在软件内看不到；词库页副标题仍写「后续可扩展复习」。
**本次完成**
- 新页面 **`src/app/help/page.tsx`**（服务端静态页）：一篇文章怎么学、导入方式（含插件读全文）、AI 推荐哪些词（学习中必推 / 已掌握不推 / 词频与水平 / 搭配 / 自适应 / 专名过滤 / 不设上限）、学习状态与「又不会了」怎么办、长文章、复习规则、外部深入解释与全文翻译、常见问题。
- 入口：首页简介 + 「复习」「使用说明」两张卡片；页脚链接；阅读页「阅读帮助」新增一句推荐规则 + 「完整说明 →」；词库页副标题改为状态效果说明并链接复习与说明；语法库副标题去掉过时文字。
- 规则：`AGENTS.md` / `CLAUDE.md` 要求改动用户可感知规则时同步更新 `/help` 与 `USER_MANUAL.md`；`USER_MANUAL.md` 顶部注明两者须一致。
**验证**：`npm test` / `npm run build` 通过。

### 2026-10-15 — 协作规则：开始前先 pull

`CLAUDE.md` / `AGENTS.md` 增加「开始前先 `git pull origin main`」，与「改完即提交」配对，避免多个 AI 工具 / 多台设备在旧代码上各改各的。（文档-only，未改代码。）

### 2026-10-15 — 阅读页组件拆分（第一步，行为不变）

**本次完成**：把 `InteractiveArticleReader.tsx` 顶部约 540 行与组件状态无关的代码原样移到 `src/components/articleReader/`：
- `domSelection.ts`：滚动定位、选区矩形、选区弹层位置、点按取词、高亮命中判断。
- `learningItemHelpers.tsx`：提示文案常量、外部深入解释链接、AI 补充解释合并、词性中文、解释完整性判断、来源徽标。
- `ReadingMasteryControls.tsx`：学习状态下拉与标题操作区。
主文件从 4596 行降到约 4110 行；代码逐字移动，仅加 `export` 与 import，`tsc` / eslint 零报错。
**未做**：组件主体（约 3900 行，状态与事件高度耦合）未拆；建议今后每次改到某块功能时顺手拆出该块，并在线上手动点验（点按高亮、拖选加词、外部深入解释、AI 预览保存）。
**验证**：`npm test`（96）/ `npm run build` 通过。

### 2026-10-15 — 复习功能 `/review`

**本次完成**
- 新页面 **`src/app/review/page.tsx`**，顶部导航新增「复习」（`AppShell.tsx`）。
- 复习总词库「学习中」词条，每组 ≤20：正面德语词头（名词带冠词）+ 最近一次原文例句（高亮本词）+ 发音；翻面看中文与简单德语解释、可跳原文。
- 三个操作：还不熟（明天再来）/ 记住了（间隔 1→3→7→14→30 天）/ 已掌握（调用 `updateVocabularyItemMastery` 写入总词库，此后选词 v2 不再推荐）。
- 调度逻辑 **`src/lib/review/reviewQueue.ts`**（纯函数 + 单测 5 项）：到期优先，其次从未复习（最近遇到优先）；排期存 localStorage（按账号），**不改数据库结构**；载入时清理已不在学习中的记录。
- 文档：PRD §5.0、USER_MANUAL §10.5、README、PROJECT_STATUS 页面表。
**已知限制**：排期不跨设备同步（需新表，后续可选）。
**验证**：`npm test`（96）/ `npm run build` 通过（`/review` 静态路由）。

### 2026-10-15 — 文档归档 + 提交 / 部署规则

**本次完成**
- **`DEVELOPMENT_LOG.md`**：2026-05-02 至 05-19 的 212 条记录归档到 `docs/archive/DEVELOPMENT_LOG_2026-05.md`，主文件从 246 KB 降到约 8 KB。
- **`PROJECT_STATUS.md`**：「最近更新」中 175 条 2026-05 及更早条目归档到 `docs/archive/PROJECT_STATUS_UPDATES_2026-05.md`，主文件从 74 KB 降到约 18 KB。
- **`AGENTS.md` / `CLAUDE.md`**：部署规则改为「改完即 commit + push 到 main；部署只走 Git；禁止本机 `vercel:prod`」；开发日志改为在顶部追加、无需读归档。原规则要求助手本机 `vercel:prod`，正是 5 月本机改动未提交、三处版本不一致的根源。
- **`README.md`**：部署说明同步。
**验证**：`npm test` / `npm run build` 通过。

### 2026-10-15 — 实验代码移出正式代码

**本次完成**
- 新建 **`experiments/vocabulary-2026-05/`**（含 README）：移入 11 个 `*.live.test.ts` OpenAI 对照实验、10 个生产未引用的实验模块（实验 prompt / schema / 拆分调用、已停用的全名词重试与诊断及其单测）、`run-vocabulary-strategy-compare.mjs`，以及 `scripts/*-report.json`、根目录 `vocab-gaullismus-report.json`（→ `reports/`）。
- 移动后的文件里，对仍在 `src/lib/articleAnalysis/` 的模块改为 `@/lib/articleAnalysis/...` 引用；报告输出路径改到 `experiments/vocabulary-2026-05/reports/`；`package.json` 的 `vocab-*:try` 脚本与审计脚本输出路径同步。
- `tsconfig.json` 排除 `experiments`；`vitest.config.ts` 默认测试排除 `experiments/**`；`vitest.live.config.ts` 包含 `experiments/**/*.live.test.ts`。
- 结果：`tsc --noEmit` **零报错**（原有 4 个 live 测试类型错误不再计入）；`npm test` 91 项通过（少的 6 项是已停用代码的单测，随代码移走）；`npm run build` 通过。

### 2026-10-15 — 部署前自动测试

**本次完成**
- `package.json` 新增 **`vercel-build`**：`vitest run && next build`。Vercel 构建优先执行该脚本，单元测试失败则构建失败、不上线。
- `.github/workflows/vercel-production.yml` 改为 **CI**：push / PR 时跑 `npm test` + `npm run build`，去掉原 vercel-action 部署步骤（部署统一走 Vercel Git 集成，避免重复部署；原步骤依赖未配置的 secrets）。
- `docs/DEPLOY_VERCEL.md` §八补充说明。
**注**：上述两个文件的改动已在提交 `c0b4e29` 中推送（提交信息误写为 "probe"，内容即本条；为不改写 main 历史未强推修正）。

### 2026-10-15 — 长文分段分析

**原因**：整文分析只送正文前 1 万字符，用插件导入的付费长文后半篇没有任何推荐。
**本次完成**
- 新增 `src/lib/articleAnalysis/splitArticleForAnalysis.ts`：按段落（必要时按句子）切成 ≤1 万字符的段，最多 4 段。
- `analyze-article/route.ts`（默认词汇模式）：第 2–4 段与第 1 段**并行**请求，各段独立做选词 v2 过滤（候选词、学习中必推都按该段计算），再用 `mergeVocabularyLists` 按词典形去重合并；阅读问题只取第一段；某段失败只加 warning。legacy（含 grammar）路径不变，仍只分析第一段。
- 费用：长文按段数线性增加（4 段约为短文 4 倍）；耗时基本不增加（并行）。
**验证**：`npm test`（97）/ `npm run build` 通过。

### 2026-10-15 — 选词 v2：过滤专有名词

**原因**：词频表把人名 / 政党名当成「罕见词」放进候选，例如词库里出现 `das Rassemblement`（法国政党）。
**本次完成**
- `articleCandidates.ts`：候选词标注「疑似专名」（全大写缩写，或大写、不在词表、也拆不成已知复合词——复合词按 2–3 段已知词 + 连接成分 s/es/n/en/e 判断）。仅作为给模型的提示，不直接删除。
- `selectVocabulary.ts`：输出后剔除——模型释义写明是人名、地名、政党、公司、品牌、机构、媒体等，或原文为全大写缩写；**学习中的词不受影响**。路由日志新增 `droppedProperNames`。
**已知限制**：维基词表也收录常见人名（如 Gianluigi、Köhler），这类只能靠模型释义判断。
**验证**：`npm test`（95）/ `npm run build` 通过。

### 2026-10-15 — 总词库分页

**原因**：词库约 700 条时一次性渲染全部卡片，浏览器明显卡顿。
**本次完成**：`src/app/vocabulary/page.tsx` 每页 50 条，列表上下各一个分页栏（上一页 / 下一页 / 第 x–y 条）；切换搜索、状态、等级、时间分组时回到第 1 页；统计卡与各 Tab 计数仍按全部词条计算。
**验证**：`npm test` / `npm run build` 通过。

### 2026-10-15 — 修复：总词库「读取词库失败 Bad Request」

**原因**：`/vocabulary` 用 `.in("vocabulary_item_id", 全部 ID)` 一次查释义与出处；词库约 700 条时 URL 超长，Supabase 返回 400。数据本身完好（核对：698 词、1487 出处、62 篇文章、27 条语法）。与选词 v2 无关，词条数增长到一定量即触发。

**本次完成**
- 新增 **`src/lib/supabase/inChunks.ts`**（`selectInChunks`，每批 100 个 ID）。
- **`src/app/vocabulary/page.tsx`**：释义、出处、文章标题改为分批查询；主词条列表改为每页 1000 行分页读取（避免超过 1000 条后被静默截断）。
- **`src/app/grammar/page.tsx`**：出处与文章标题同样分批（预防）。

**验证**：`npm test`（93）/ `npm run build` 通过。

### 2026-10-15 — 选词 v2：只推用户不认识的词（词频表 + 词库画像）

**背景**：本地 5 月 17–19 日的工作此前未提交到 GitHub（线上为 5 月 25 日 CLI 部署）；本次先原样提交为 `local-work` 分支，再在其上叠加选词 v2。

**问题**：推荐词几乎全是名词、偏简单（很多已掌握），真正不会的词（动词、副词、连接词）反而漏推。原因：
- 选词完全由 `gpt-4o-mini` 凭感觉完成，只有一个 CEFR 标签可参考；
- 已掌握剔除要求 `normalized_key` + 词性**完全一致**，而两者都由模型自由生成，常对不上；
- 手动再次添加已掌握的词时，状态不变，仍被剔除。

**本次完成**
- **新增 `src/lib/vocabSelection/`**：德语词频表（8 万词，OpenSubtitles + 德语维基合并；生成脚本 `scripts/build-german-frequency.py`）、`frequency.ts`（屈折回退、瑞士 ss→ß、去冠词比对键）、`userVocabProfile.ts`（等级分界线 + 自适应）、`articleCandidates.ts`、`selectVocabulary.ts`（候选/必推 prompt 段 + 输出后确定性过滤）。
- **`src/app/api/analyze-article/route.ts`**：vocab-first 与 legacy 两条路径都接入选词 v2；模型改为 **`gpt-5-mini`**（`reasoning_effort: low`），`OPENAI_ANALYSIS_MODEL` 可覆盖。
- **`openaiArticleAnalysis.ts`**：两个 SYSTEM_PROMPT 均加【用户词汇画像优先】段。
- **`src/lib/supabase/vocabulary.ts`**：`fetchVocabularyProfileRowsForArticleAnalysis`；`persistManualVocabularyItem` 新增 `reactivateIfMastered`。
- **`InteractiveArticleReader.tsx`**：框选添加、表单添加两处传 `reactivateIfMastered: true`（仅此 2 行）。
- **未改动**：外部深入解释、整篇翻译外链、框选、高亮、保存流程、按需语法解释、导入。

**验证**：`npm test` 全部通过；`npm run build` 通过。未做真实 OpenAI 调用，需在 App 内重新分析文章实测。

**已知问题**：词频是近似，需靠用户标记校准；复合词多不在词频表内，一律进入候选。

**部署**：PR #2 合并到 main（`ecaabe8`），已 Promote 为 Production。过程中曾误把基于旧 GitHub 代码的 PR #1 自动部署上线，已 Instant Rollback 到 5 月 25 日版本后再上线 PR #2。今后**只走 Git 合并部署**，不再本机 `vercel:prod`（见 `docs/DEPLOY_VERCEL.md` §八）。

**文档**：`docs/USER_MANUAL.md` §7.2、§8.1–8.2、§9.2 改为选词 v2 规则；`docs/DEPLOY_VERCEL.md` 新增 §八。


## 2026-12-19 整文分析模型 gpt-5-mini → gpt-6.1-terra

- 现象：点「AI 分析本文」报 `404 The model gpt-5-mini has been deprecated`，反复出现；写入 0 内容。
- 原因：OpenAI 于 2026-12-11 下线 gpt-5-mini，官方替代 gpt-6.1-terra。
- 改动：`src/app/api/analyze-article/route.ts` 默认模型改为 `gpt-6.1-terra`；`isReasoningModel` 正则扩到 `gpt-6`（不传 temperature，用 `reasoning_effort: low`）。同步 `.env.example`、README、docs。
- 提醒：Vercel 若设置过 `OPENAI_ANALYSIS_MODEL=gpt-5-mini` 需删掉或改值。`gpt-4o-mini` 将于 2027-01-14 下线（import-image、enrich-grammar、enrich-vocabulary、explain-grammar-selection），未改。


## 2026-12-19 gpt-4o-mini → gpt-6-luna

- 改动：`import-image`、`enrich-grammar`、`enrich-vocabulary`、`explain-grammar-selection` 四个路由默认模型改为 `gpt-6-luna`（支持图片输入），去掉 temperature，加 `reasoning_effort: "low"`；后三者可用 `OPENAI_LIGHT_MODEL` 覆盖，截图导入仍用 `OPENAI_VISION_MODEL`。同步 `.env.example`、README、PRD。
- 验证：`npm run build` 通过；未做真实 API 调用。
- 风险：gpt-6-luna 对 `response_format` json_schema 的支持官方页未明确，需 Preview 实测。


## 2026-12-19 划选整句不带入发音按钮文字

- 现象（GrokBot 发现）：文章里高亮词多，划选整句点「解释语法」时选区跨过高亮词，`range.toString()` 把隐藏浮层里的「发音」按钮文字一起带进去，发给接口后 400。
- 改动：`domSelection.ts` 新增 `getRangeVisibleText`（跳过 aria-hidden 内的文字节点）；`InteractiveArticleReader.tsx` 的 `showSelectionUiForRange` 改用它。与 2026-11-27 的选区矩形修复同一思路。
- 验证：`npm test` 206 通过，`npm run build` 通过；未在浏览器实测。


## 2026-12-19 文档：模型下线应对办法

- `docs/DEPLOY_VERCEL.md` 新增「OpenAI 模型被下线时怎么办」（各功能模型与环境变量对照、应急与根治步骤）；`PROJECT_STATUS.md` 把 PR #19/#20/#21 更新为已合并上线。
- 未改代码；build 未受影响。
