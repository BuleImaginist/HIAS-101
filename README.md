<div align="center">

# HIAS 生存手册

国科大杭州高等研究院（非官方）学生选课经验与校园办事手册

<p>
  <a href="https://buleimaginist.github.io/HIAS-101/">
    <img src="https://img.shields.io/badge/%E6%89%93%E5%BC%80%E6%89%8B%E5%86%8C%E9%A6%96%E9%A1%B5-2563eb?style=for-the-badge&amp;logo=githubpages&amp;logoColor=white" height="42" alt="打开 HIAS 生存手册首页">
  </a>
</p>

[![2026秋课表](https://img.shields.io/badge/2026秋课表-10个开课单位_·_126门课程-10b981?style=flat-square)](https://buleimaginist.github.io/HIAS-101/courses/)
[![VitePress](https://img.shields.io/badge/VitePress-1.6-646cff?style=flat-square&logo=vitepress&logoColor=white)](https://vitepress.dev/)
[![Vue 3](https://img.shields.io/badge/Vue-3_+_TypeScript-42b883?style=flat-square&logo=vuedotjs&logoColor=white)](https://vuejs.org/)

[选课大舞台](https://buleimaginist.github.io/HIAS-101/courses/) ·
[办事指南](https://buleimaginist.github.io/HIAS-101/life/) ·
[写课程评价](https://buleimaginist.github.io/HIAS-101/review) ·
[投办事指南](https://buleimaginist.github.io/HIAS-101/life-submit) ·
[排行榜](https://buleimaginist.github.io/HIAS-101/leaderboard)

</div>

## 一、站点内容与投稿方式

### 1. 站点有什么内容

站点分为选课经验和办事指南两个板块：

- **选课经验**（[选课大舞台](https://buleimaginist.github.io/HIAS-101/courses/) · [双维排行榜](https://buleimaginist.github.io/HIAS-101/leaderboard)）
  - 收录 2026 年秋季学期全院 10 个开课单位的 126 门课程，可按学院、培养层次、考核方式以及 8 类 116 个标签筛选。
  - 课程详情页展示课程编码、课次、学分、学时和打分份数。有完整打分才展示雷达图。个人笔记和表态只保存在本机浏览器。
  - 默认按公开评价数量展示经验。每门课有至少 3 份完整打分后才参与加权评分排名。昵称自愿公开，同名会合并。
  - 内置纯前端模拟周课表，支持周次与节次双维度冲突标红，并可导出为 PNG、ICS、CSV 或 TXT 文件。
- **办事指南**（[办事指南广场](https://buleimaginist.github.io/HIAS-101/life/)）
  - 内容由同学根据实际经历投稿。
  - 支持关键词检索；距上次核验超过 12 个月的指南会自动标出“待复核”，详情页底部提供实测打卡留言。

<details>
<summary>查看 2026 秋已收录开课单位（10 个单位，共 126 门课程）</summary>

| 开课单位 | 课程数 | 开课单位 | 课程数 |
|---|---:|---|---:|
| `00` 公共课与选修课 | 19 | `05` 化学与材料科学学院 | 14 |
| `01` 智能科学与技术学院 | 14 | `06` 药物科学与技术学院 | 10 |
| `02` 生命与健康科学学院 | 13 | `07` 环境学院 | 10 |
| `03` 基础物理与数学科学学院 | 10 | `08` 分子医学院 | 5 |
| `04` 物理与光电工程学院 | 25 | `09` 科创中心 | 6 |

</details>

### 2. 怎么投稿与反馈

不熟悉 Git 或没有 GitHub 账号都可以轻松投稿，支持以下三种途径（详见 [投稿指南](./docs/guide/contribute.md)）：

1. **无 GitHub 账号投稿（最便捷，推荐）**
   - **邮箱投稿**：在 [写课程评价](https://buleimaginist.github.io/HIAS-101/review) 或 [投稿办事指南](https://buleimaginist.github.io/HIAS-101/life-submit) 填好内容后，点击“邮件投稿”或“复制文本卡片”，直接发送至维护者邮箱 `blueartistf@gmail.com`（也可直接发邮件写明课程评价或办事指南内容），由维护者代为脱敏收录。
   - **腾讯文档问卷**：可直接填写 [课程评价收集表](https://docs.qq.com/form/page/DUGpJV2FLSVJHeERQ) 或 [办事指南收集表](https://docs.qq.com/form/page/DUER0S2ZYem1IUU94)，也可在站内填好后复制文本卡片并粘贴到对应问卷。
2. **GitHub Issue 表单投稿（免本地 Git）**
   - 课程评价：打开 [写课程评价](https://buleimaginist.github.io/HIAS-101/review)（或在任意课程页点击“写评价”），填好评分、标签和正文后，点击“GitHub Issue 提交”即可自动预填表单，核对后提交即可。
   - 办事指南：打开 [投稿办事指南](https://buleimaginist.github.io/HIAS-101/life-submit) 发布新内容，或在已有指南页点击“补充 / 纠错”。
   - 快捷入口：[课程经历 Issue](https://github.com/BuleImaginist/HIAS-101/issues/new?template=course-review.yml) · [办事指南 Issue](https://github.com/BuleImaginist/HIAS-101/issues/new?template=life-guide.yml) · [纠错 / 隐私脱敏 / 下架通道](https://github.com/BuleImaginist/HIAS-101/issues/new?template=report-takedown.yml)。
3. **网页 / 本地提 Pull Request**
   - 习惯用 GitHub 的同学可以在投稿页点击“复制 Markdown”，再点“网页提 PR”直接提交修改，或按下方协作说明本地提交 PR。

## 二、技术栈

站点默认纯静态托管在 GitHub Pages，无需服务器；后期计划进一步完善线上部署与云端服务扩展

| 部分 | 技术选型 | 说明 |
|---|---|---|
| 站点框架 | VitePress 1.6、Vue 3、TypeScript | 内容写在 Markdown 中，通过自定义主题和 19 个 Vue 3 业务组件实现课程筛选、SVG 图表、富文本评课台和排行榜。 |
| 数据与搜索 | VitePress Data Loaders、内置本地搜索 | `courses.data.ts` 和 `life.data.ts` 在构建时解析课程 frontmatter，自动聚合四维评分与成绩分布；`config.mts` 自动扫描目录生成侧边栏，并屏蔽按教师姓名和首字母检索。 |
| 前端交互 | 浏览器端状态存储与导出模块 | 模拟周课表和冲突检测通过 `localStorage` 保存在本机，支持导出 PNG、ICS、CSV 和 TXT；`content-moderation.ts` 在前端做脏话、隐私和违规词校验。 |
| 托管与部署 | GitHub Pages、GitHub Actions | 在仓库的 Settings → Pages 将发布源设为 GitHub Actions。此后推送到 `main` 时，[`.github/workflows/deploy.yml`](./.github/workflows/deploy.yml) 会自动构建并部署。 |
| 可选云端扩展 | Cloudflare Workers、Cloudflare KV | 默认关闭，启用前须另行审核隐私、授权、滥用防护及撤稿流程。仓库内置两个 Worker 脚本：[`review-submit-worker.js`](./workers/review-submit-worker.js) 负责匿名创建 Issue 和实时贡献榜，[`comments-worker.js`](./workers/comments-worker.js) 负责全院共享评论、点赞与表情表态。两者均含 IP 限流，并支持按需开启 Turnstile 和 OpenAI Moderation。 |

## 三、如何协作贡献

### 1. 本地开发

本地和合并前检查使用 Node.js 22 和 npm 10。`npm run docs:check` 核对排课正文与投稿格式，`npm run docs:build` 生成站点。

```bash
git clone https://github.com/BuleImaginist/HIAS-101.git
cd HIAS-101
npm install

npm run docs:dev      # 启动本地预览（http://localhost:5173/HIAS-101/）
npm run docs:build    # 生产构建检查
npm run docs:preview  # 预览构建产物
```

### 2. 主要目录

```text
HIAS-101/
├── docs/
│   ├── courses/                # 10 个开课单位目录（126 门课程 Markdown）
│   ├── life/                   # 办事指南 Markdown 目录
│   ├── guide/                  # 投稿指南、评价/办事模板
│   ├── public/emojis/          # 自定义矢量表情资源（如 croc.svg）
│   └── .vitepress/
│       ├── config.mts          # 站点配置、侧边栏自动生成与脱敏搜索
│       ├── data/site-config.ts # 全站集中配置（学院、标签、表情、直投与评论接口）
│       ├── data/               # Data Loaders、课表与导出、榜单、评论和内容审核
│       └── theme/              # Layout、样式变量与 19 个 Vue 3 业务组件
├── workers/                    # 可选 Cloudflare Workers 脚本（匿名直投 / 云端评论）
└── .github/                    # Issue 表单模板与 GitHub Pages 自动部署配置
```

### 3. PR 协作说明

- **补充课程评价**：编辑 `docs/courses/<开课单位>/<课程名>.md`，在 `## 同学评价` 末尾按 [标准课程评价模板](./docs/guide/template.md) 顺延序号追加。构建时会自动重算评分和标签。
- **新增或修订办事指南**：在 `docs/life/` 下参考 [办事指南模板](./docs/guide/life-template.md) 新建或修改 `.md` 文件，侧边栏和办事广场会自动收录。
- **功能开发与配置修改**：调整学院、标签、表情或接入云端 Worker 时，统一修改 [`docs/.vitepress/data/site-config.ts`](./docs/.vitepress/data/site-config.ts)。提交 PR 前请先运行 `npm run docs:check` 和 `npm run docs:build` 确认没有校验或构建错误，并保留“不索引教师姓名和首字母”的搜索过滤逻辑。

### 4. 社区公约与免责声明

提交内容或代码都需遵守 [社区公约](./docs/rules.md)：

1. **客观理性**：围绕课程内容、任务负担、考核方式和实际办事流程来写，严禁人身攻击和造谣。
2. **隐私脱敏**：授课教师统一写姓名拼音首字母大写，不要在正文或评论中透露真实姓名、学号、联系方式或具体课题组。
3. **版权底线**：不要上传、粘贴或索要受版权保护的历年试卷原题、未公开课件、内部讲义或题库。
4. **非官方说明**：本项目由 HIAS 学生自发维护，不代表学校、学院或授课教师立场。页面内容均为个人体验，选课与办事请以教务系统及学校最新通知为准。

### 本地验证

建议使用 Node.js 22。在项目根目录运行下列命令。浏览器回归直接加载本地构建产物，并屏蔽站外请求。本机默认使用 Chrome，持续集成环境使用 Playwright 的 Chromium。

```sh
npm ci
npm run docs:check
npm run typecheck
npm run docs:build
npm run test:e2e
```

### 跨学期维护

- 首次录入的课程用 `docs/.vitepress/data/initial-courses.json` 固定初始班次、站内编号和原始路径。保留这份映射不变。姓名、课程名和网址不用于推断新学期对应关系。
- 新学期新增独立页面，显式写入 `courseId` 和 `term`。经核实为同一课程时沿用编号，另开课程分配新的唯一编号。一个学期内同一课程的多班放在同页。同学期的班次代码必须唯一。历史课程保留原页，换学期时更新 `academic-term.ts` 中的当前学期及参考周一。
- 课程目录和模拟排课使用当前学期。历史课程可保留评价。旧计划的班次失效后需要重新选择。不要用新学期代码替换原计划或把同名课程自动合并。
- 日历导出按北京时间计算。默认周一和 13 节时间仅作参考。请根据校区通知调整再导出，临时停课和补课需另外处理。`npm run docs:check` 会回读当前学期每个班次的日历事件，校验时间、教室、标题和唯一编号。
