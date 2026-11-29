# 后期功能扩展指南（维护者手册）

**HIAS 生存手册**采用 **「静态零成本托管 + 模块化可插拔扩展层」** 架构，所有配置集中在 `docs/.vitepress/data/site-config.ts`。以下是后期按需扩展核心能力的最简步骤。

---

## 扩展 1：3 分钟开启「免 GitHub 匿名一键直投」

仓库已内置零依赖的 Cloudflare Worker 脚本：`workers/review-submit-worker.js`（已内置 IP 限流、多层脏话/隐私过滤与可选 Cloudflare Turnstile 人机校验）。启用后，非技术院系同学在 [投稿引导助手](/review) 点一下 **「一键匿名直接提交」**，后台会自动将投稿转为排版规范的 GitHub Issue，同学全程零感知 GitHub！

### 部署步骤（Cloudflare Workers 免费额度：每天 10 万次请求）

1. **生成细粒度 GitHub Token**：
   - 打开 GitHub → **Settings** → **Developer settings** → **Personal access tokens** → **Fine-grained tokens** → **Generate new token**。
   - Repository access 仅勾选 `HIAS-101`；Permissions 仅给 **Issues: Read and write**。
2. **部署 Cloudflare Worker**：
   - 登录 [Cloudflare Dashboard](https://dash.cloudflare.com/) → **Workers & Pages** → **Create Worker**。
   - 将本仓库 `workers/review-submit-worker.js` 的内容粘贴进去并点击 **Deploy**。
3. **配置环境变量（Worker → Settings → Variables and Secrets）**：
   - `GITHUB_TOKEN`（Secret，必填）：粘贴第 1 步生成的 Token。
   - `GITHUB_REPO`（Text，可选）：`BuleImaginist/HIAS-101`
   - `ALLOWED_ORIGIN`（Text，可选）：`https://buleimaginist.github.io`
   - `LEADERBOARD_KV`（KV Binding，推荐）：绑定一个 KV 命名空间，同时用于**实时评价数排行榜计数**与**每 10 分钟同 IP 最多 5 篇的防刷限流**。
   - `TURNSTILE_SECRET`（Secret，可选）：配置后自动启用 Cloudflare Turnstile 人机校验。
4. **在前端启用**：
   - 打开 `docs/.vitepress/data/site-config.ts`，将你的 Worker 地址填入 `submission.webhookUrl`，推送到 `main` 分支后，投稿台会自动出现 **「站内一键匿名直投」** 卡片，排行榜也会自动拉取云端实时计数。
   - 若使用腾讯文档收集表 / 腾讯问卷 / 飞书表单收集，可直接把通用表单网址填入 `submission.surveyUrl`，或分别填入 `submission.courseSurveyUrl`（课程评价）与 `submission.lifeSurveyUrl`（办事指南）；邮件投稿接收地址位于 `submission.email`。

---

## 扩展 2：全院共享自由评论、点赞与表情表态（Cloudflare Worker + KV）

每门课程页面的每条 `### 评价 N`（以及办事指南详情页底部）均已挂载独立自由评论区、点赞与快捷表情表态（未配置后端时默认进入「本机体验模式」并给出明确提示）。如需跨设备全院实时共享讨论，只需 3 分钟部署 `workers/comments-worker.js`：

1. 登录 [Cloudflare Dashboard](https://dash.cloudflare.com/) → **Storage & Databases** → **KV** → 创建一个命名空间（如 `HIAS_COMMENTS_KV`）。
2. 新建一个 Cloudflare Worker，粘贴本仓库 `workers/comments-worker.js` 的代码并点击 **Deploy**（已支持 `GET /comments`、`POST /comments`、`POST /likes`、`POST /reactions`、IP 限流与基于 IP 指纹的防重复刷赞/刷表情）。
3. 在该 Worker 的 **Settings → Bindings** 中新增 KV Namespace 绑定：
   - Variable name：`COMMENTS_KV`
   - KV namespace：选择第 1 步创建的 `HIAS_COMMENTS_KV`
4. 在 **Settings → Variables** 中添加：`ALLOWED_ORIGIN` = `https://buleimaginist.github.io`。
5. 打开 `docs/.vitepress/data/site-config.ts`，把该 Worker 地址填入 `comments.apiUrl`：
   ```ts
   comments: {
     apiUrl: 'https://hias-comments.你的子域.workers.dev',
     provider: 'none',
     walineServerUrl: '',
   }
   ```
6. 推送后，全站评论、点赞与快捷表情表态将自动切换为**云端全院实时共享模式**，免登录、零 GitHub 门槛！

> 如另需在整门课程页面最底部挂载 Waline 讨论区，也可将 `comments.provider` 改为 `'waline'` 并填入 `walineServerUrl`。

---

## 扩展 3：评论与评价安全审核体系（双端校验 + 可选 AI 语义升级）

本站已落地三层渐进式内容安全审核方案：

1. **第 1 层 · 前端即时拦截（已启用）**：位于 `docs/.vitepress/data/content-moderation.ts`，对评价与自由评论执行全半角归一化、去零宽字符、去插空符号（拦截变形脏话）、手机号/身份证号隐私拦截及学术作弊词拦截。
2. **第 2 层 · Cloudflare Worker 服务端强校验与限流（已内置）**：`workers/comments-worker.js` 与 `workers/review-submit-worker.js` 在服务端复检所有规则、字数上限与 IP 频率限制，防止绕过前端直接刷接口。
3. **第 3 层 · 免费 AI 语义审核（1 行环境变量即开）**：在 Worker 的 **Settings → Secrets** 中配置 `OPENAI_API_KEY`，服务端会自动调用 `omni-moderation-latest` 审核接口识别隐晦人身攻击与新型网络辱骂词。

---

## 扩展 4：新增课程、标签、表情或办事指南分类

- **新增或更新课程**：在 `docs/courses/` 对应开课单位目录下放入 `.md` 文件，侧边栏、课程大舞台与模拟周课表会自动识别收录。
- **自定义 8 维标签**：在 `docs/.vitepress/data/site-config.ts` 中调整 `tagCategories`、`featuredTags`、`positiveTags` 与 `cautionTags` 即可同步更新评课台与首页筛选栏。
- **扩展自定义高清表情**：把矢量 SVG 放入 `docs/public/emojis/` 并在 `docs/.vitepress/data/custom-emojis.ts` 注册，`config.mts` 的 Markdown 渲染器与前端 Vue 组件会自动同步识别。
- **防人身攻击检索保护**：首页课程广场搜索与 VitePress 全站本地搜索均已剔除教师姓名与首字母匹配，维护新功能时请务必保留该保护约定。
