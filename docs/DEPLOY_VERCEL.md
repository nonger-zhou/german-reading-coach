# 部署到 Vercel（German Reading Coach）

本文档说明如何将本仓库部署到 [Vercel](https://vercel.com/)（推荐方式）。应用为 **Next.js App Router**，无需静态导出。

## 前置条件

- GitHub / GitLab / Bitbucket 仓库（推荐），或本地用 **Vercel CLI** 直接上传。
- Vercel 账号（可用 GitHub 登录）。
- 已在 Supabase 跑过 **`schema.sql`** 与相关 **`fixes`**（与个人本地一致）。

## 一、推荐：Dashboard 连接 Git 仓库

1. 登录 [Vercel Dashboard](https://vercel.com/dashboard) → **Add New…** → **Project**。
2. **Import** 你的 Git 仓库；Framework Preset 选 **Next.js**（通常会自动识别）。
3. **Root Directory**：仓库根目录（默认即可）。
4. **Build & Output**：保持默认 **`npm run build`** / **`.next`**。
5. **Environment Variables**（与本地 **`.env.example`** 对应，**勿**把真实密钥提交到 Git）：

   | Name | 说明 |
   |------|------|
   | `NEXT_PUBLIC_SUPABASE_URL` | Supabase Project URL |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase anon public key |
   | `OPENAI_API_KEY` | OpenAI API Key（服务端专用） |
   | `ALLOW_INSECURE_IMPORT_TLS` | 可选；仅当生产抓取个别 HTTPS 站点 TLS 失败且网络可信时为 `1`（有风险） |
   | `ALLOW_INSECURE_OPENAI_TLS` | 可选；同上，针对 OpenAI 连接 |

   **说明**：`NODE_ENV` 由 Vercel 自动设置，无需手写。

6. 点击 **Deploy**。首次部署完成后会得到形如 **`https://<project>.vercel.app`** 的预览/生产域名。

## 二、Supabase 生产环境必须改的两处

部署成功后，将 **线上域名** 加入 Supabase：

1. **Authentication → URL Configuration**
   - **Site URL**：填你的正式站点，例如 `https://你的项目.vercel.app`（若先用预览域名也可填预览 URL）。
   - **Redirect URLs**：追加至少：
     - `https://你的域名/auth/recovery`
     - `https://你的域名/**`（若控制台支持通配）或逐条添加 `/login`、`/signup`、`/` 等回调需求路径。

2. 本地清单里的 **`http://localhost:3000/auth/recovery`** 可保留，以便本地调试。

否则登录、邮件重置密码、OAuth 回调可能在生产环境失败。

## 三、CLI 部署（可选）

已在本地安装 Node 时：

```bash
npm install
npx vercel login
npx vercel          # 预览部署
npx vercel --prod   # 生产部署
```

首次会在浏览器完成登录；项目根目录会生成 **`.vercel`**（已在 **`.gitignore`** 中忽略）。CLI 部署同样需在 Dashboard 或 `vercel env pull` 中配置环境变量。

常用脚本（见根目录 **`package.json`**）：

```bash
npm.cmd run vercel       # 预览
npm.cmd run vercel:prod  # 生产
```

若出现 **`unable to verify the first certificate`**（常见于 Windows 代理 / 企业根证书），可改用：

```bash
npm.cmd run vercel:prod:system-ca
```

（为子进程设置 **`NODE_OPTIONS=--use-system-ca`**，需 **Node 20.19+** 或 **22.9+**。）仍失败时请用 **Git 推送到已连接 Vercel 的分支** 或 **§七** GitHub Actions。

## 四、Serverless 限时（链接导入 / AI）

以下 Route 使用了较长的 **`export const maxDuration`**（如 **`/api/import-url`** 最高 **300s**）：

- **Vercel Hobby**：单函数最长执行时间通常 **低于** 300 秒（以 [官方文档](https://vercel.com/docs/functions/serverless-functions/runtimes#max-duration) 为准）。若链接导入在生产仍超时，可考虑升级套餐或缩短抓取场景。
- **Pro / Enterprise**：可按计划配置更高的 **`maxDuration`**（需在 Dashboard → Project → Functions 或计划中确认）。

若暂未升级，仍可正常使用导入；极端长页面可能需在服务端限时内失败并提示用户改用手动粘贴。

## 五、部署后自检

1. 打开线上 **`/`**，确认页面加载。
2. **登录 / 注册**（确认 Redirect URLs 正确）。
3. **`/settings/supabase-test`**：已登录时应能读 `profiles`。
4. **`/import`** 链接导入一篇短文；**`/articles/[id]`** 跑一次真实 AI 预览（需已配置 **`OPENAI_API_KEY`**）。
5. **阅读页词汇卡**：若仍见 **底部「状态」+ 下拉**、标题旁 **静态「学习中」** 徽标、或主标题已带 **der/die/das** 却仍显示 **「名词性：…」**，说明当前浏览器访问的 **Production 构建仍较旧**。请到 Vercel 该项目 **Deployments** 确认最新一条 **Production** 是否刚成功；本地修改后须 **`npm.cmd run vercel:prod`**（或 push 触发 §七 / Dashboard 连 Git），并对线上域名 **硬刷新**（Ctrl+Shift+R）或无痕窗口验证。**仅复制无 `.git` 的项目目录**时，不会自动推送到远程，须用 CLI 部署或先同步到有远程的仓库。

## 六、自定义域名（可选）

在 Vercel 项目 **Settings → Domains** 绑定自有域名，并把该 HTTPS 地址同步到 Supabase **Redirect URLs** 与 **Site URL**。

## 七、GitHub Actions 自动部署 Production（可选）

仓库已提供 **`.github/workflows/vercel-production.yml`**：在 **push 到 `main`** 或 **手动 workflow_dispatch** 时执行 `npm ci` → `npm run build` → **`vercel --prod`**。

1. 在 GitHub 仓库 **Settings → Secrets and variables → Actions** 新建 Secrets：
   - **`VERCEL_TOKEN`**：Vercel → **Account Settings → Tokens** 创建。
   - **`VERCEL_ORG_ID`**、**`VERCEL_PROJECT_ID`**：本地项目根目录执行过 `npx vercel link` 后，查看 **`.vercel/project.json`** 中的 `orgId` 与 `projectId`（该目录已在 **`.gitignore`**，勿提交）。
2. 将代码 **push 到 `main`** 后，在 GitHub **Actions** 页查看运行结果。

若未配置上述 Secrets，可删除该 workflow 或忽略失败步骤，改用最稳妥的 **Dashboard 连接 Git 仓库**（见第一节），由 Vercel 在每次 push 时自动构建部署。

## 八、当前实际部署方式（2026-10-15 更新）

- Vercel 项目**已连接 GitHub**（`nonger-zhou/german-reading-coach`）：**合并 / 推送到 `main` 即自动部署 Production**；其他分支自动生成 Preview。
- **不要再从本机 `npm.cmd run vercel:prod` 部署**：它上传的是本机文件（含未提交改动），会让线上与 GitHub 不一致。2026-05 曾因此导致 GitHub 落后线上。
- 环境变量目前**只配置了 Production**（`OPENAI_API_KEY`、`NEXT_PUBLIC_SUPABASE_*`），所以 Preview 部署无法登录 / 分析；如需在 Preview 测试，在 Vercel → Environment Variables 给 Preview 也勾上。
- 可选：**`OPENAI_ANALYSIS_MODEL`**（默认 `gpt-6.1-terra`）。
- **部署前自动测试（2026-10-15）**：`package.json` 有 **`vercel-build`** 脚本（`vitest run && next build`），Vercel 构建时优先用它——**单元测试不通过就不会上线**。
- **GitHub Actions**（`.github/workflows/vercel-production.yml`，名称 CI）：每次推送 / PR 跑 `npm test` + `npm run build`，只做检查、**不再部署**（原「七、GitHub Actions 自动部署」已停用，部署统一由 Vercel Git 集成完成）。
- 出问题时：Vercel → Deployments → 上一条 Production → ⋯ → **Instant Rollback**。回滚期间新部署**不会自动上线**，需对新部署点 **Promote** 解除。



## 附：新用户注册邮件通知（可选，2026-10-15）

Production 环境变量：`RESEND_API_KEY`（Sensitive）、`SIGNUP_NOTIFY_TO`、`SIGNUP_WEBHOOK_SECRET`（Sensitive），可选 `SIGNUP_NOTIFY_FROM`。部署后在 Supabase SQL Editor 执行 `supabase/fixes/011_signup_notify.sql`（先把其中的占位密钥换成与 `SIGNUP_WEBHOOK_SECRET` 相同的值）。详见 `docs/DATABASE.md` §10.8。


## 附：自定义域名 reading.nonger.com（2026-11-21）

1. Vercel → 项目 → Settings → Domains → Add `reading.nonger.com`（分配给 Production）。Vercel 会显示要添加的 CNAME 目标。
2. Cloudflare → nonger.com → DNS → 添加 `CNAME`，名称 `reading`，目标填 Vercel 显示的值，**代理状态：仅 DNS（灰云）**。灰云下 nonger.com 的 Notion Worker（通配路由）不会拦截此子域名，证书由 Vercel 签发。
3. Supabase → Authentication → URL Configuration：Site URL 改为 `https://reading.nonger.com`；Redirect URLs 加 `https://reading.nonger.com/**`（保留旧地址条目）。
4. Supabase SQL Editor 重跑 `supabase/fixes/011_signup_notify.sql` 的函数部分（`create or replace function …`，URL 已改为新域名）。
5. Chrome 插件升到 0.1.7（打开新域名导入页；旧域名仍能接收草稿），在 `chrome://extensions/` 重新加载。
6. 旧地址 `german-reading-coach.vercel.app` 保留不跳转。注意浏览器本地设置（当前学习语言、自动生成开关）和登录状态按网址分开，新地址需重新登录一次。


## 附：OpenAI 模型被下线时怎么办（2026-12-19）

**现象**：功能点了报 `404 The model xxx has been deprecated`（例：2026-12-11 gpt-5-mini 下线，「AI 分析本文」全部失败）。

**当前各功能用的模型（均可用环境变量覆盖，改完在 Vercel 重新部署即可，不用改代码）**

| 功能 | 默认模型 | 环境变量 |
|---|---|---|
| 整文分析（AI 分析本文） | `gpt-6.1-terra` | `OPENAI_ANALYSIS_MODEL` |
| 截图 / 拍照导入 | `gpt-6-luna` | `OPENAI_VISION_MODEL` |
| 词汇补充、语法补充、语法选段解释 | `gpt-6-luna` | `OPENAI_LIGHT_MODEL` |

**处理步骤**
1. 看报错里的模型名，打开 OpenAI 弃用页（https://developers.openai.com/api/docs/deprecations）查官方推荐的替代模型。
2. 应急：在 Vercel → Settings → Environment Variables 设上面对应的环境变量为替代模型，重新部署。
3. 根治：把代码默认值改成替代模型，走 PR + Vercel Preview 验证后再合并（只走 Git，不本机 `vercel:prod`）。
4. 注意：gpt-5 / gpt-6 / o 系列按「推理模型」调用——不传 `temperature`，传 `reasoning_effort: low`（`analyze-article/route.ts` 的 `isReasoningModel`）；换成其他系列前先确认参数是否兼容。
5. 检查 Vercel 里是否残留旧模型名的环境变量（残留会让代码默认值失效）。

**已知时间表**：`gpt-4o-mini` 于 2027-01-14 下线（已换为 `gpt-6-luna`）。以后每隔一段时间看一眼弃用页。
