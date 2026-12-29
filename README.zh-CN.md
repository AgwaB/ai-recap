<!-- README translation source: README.md sha256=06ab206dc3eb5a04401af148a7019dd0ed42b2c6283a5ca8ca2654b4c4e4748d -->
# ai-recap

<p>
  <a href="README.md">English</a> · <strong>简体中文</strong> · <a href="README.ja.md">日本語</a> · <a href="README.ko.md">한국어</a> · <a href="README.es.md">Español</a>
</p>

**把你和 AI 编程助手共度的一年，做成卡片和一张小票。**

适用于 Claude Code、Codex 和 Pi 的技能。它统计你电脑上已有的日志，大约一分钟后在浏览器中打开你的年度回顾。

![五张示例卡片：总 token 数、万圣节也在工作、增删的代码行数、带头像的年度类型，以及一张小票](docs/hero.png)

<sub>示例卡片中的数字均为虚构。</sub>

## 安装

需要 [Node.js](https://nodejs.org) 22.15 或更高版本，无需安装其他东西。

**Claude Code 和 Codex**

```bash
npx skills add AgwaB/ai-recap -g
```

**Pi**

```bash
pi install git:github.com/AgwaB/ai-recap
```

## 使用方法

| 助手 | 输入 |
|---|---|
| Claude Code、Pi | `/ai-recap 用中文` |
| Codex | `$ai-recap 用中文` |

直接说“帮我做一份 AI 年度回顾”也可以。

1. 卡片会在浏览器中打开。
2. 它只问一个问题：**要分析你的对话吗？** 可选*少量*、*全部*或*不用*。同意后会多出两张卡片：你花时间最多的事，以及你说得最多的话。这可能会消耗大量 token。
3. 用卡片下方的按钮分享。

它会用你提问的语言回答，无法判断时使用英语。卡片本身只有英语和韩语两种，用中文提问时会生成英语卡片。

## 卡片

![另外九张示例卡片](docs/cards.png)

**几乎不会有两个人拿到同一套卡片。** 颜色、图案和文字位置都由你这一年的记录决定。下面是四个人的同样四张卡片：

![四个人的同样四张卡片，颜色、图案和版式各不相同](docs/looks.png)

你还会得到十四种类型中的一种，配有专属头像，以及让你成为这一类型的数字。衣服的高低代表一月到十二月的用量。

![十四种带头像的类型：Night Shift Lead、Night Owl、Early Bird、Lunch Skipper、Weekend Warrior、Deadline Sprinter、One-Model Loyalist、Model Sommelier、Model Hopper、Code Janitor、Code Factory、Repo Octopus、Prolific Author、Speed Reader](docs/types.png)

节日里也在努力工作？那一天会有专属卡片：元旦、情人节、圆周率日、愚人节、万圣节、感恩节、圣诞节或跨年夜。韩语卡片中没有感恩节，取而代之的是春节、儿童节和中秋节（韩国节日）。

如果日志不足以生成某张卡片，它就不会出现。

## 分享

| 按钮 | 作用 |
|---|---|
| **X、Threads** | 复制图片，并打开已填好文字的发帖窗口。粘贴图片（手机上：长按输入框，点“粘贴”）后即可发布。选择全部卡片时，X 会得到一段串起所有卡片、配有音乐的视频或一张包含所有卡片的图片；Threads 会保存带编号的视频或图片，供你一起挑选。 |
| **Instagram** | 按动态或快拍尺寸保存图片，并复制文案。 |
| **保存** | 保存当前卡片或全部卡片。 |
| **地球** | 复制一个链接，任何人都能通过它看到你的卡片。无需账号、无需登录，也无需上传。 |

本仓库的地址只会以很小、很淡的字印在小票底部，不会出现在帖子的文字里。如果你请助手替你发布了一个页面，帖子里会带上该页面的链接。

如果浏览器拒绝访问剪贴板，图片会被保存下来，链接则显示在文本框里，供你手动复制。链接很短，不到 500 个字符，旧链接仍然可以打开。

在朋友的链接中点击 **VS** 复制代码，再粘贴到自己的回顾页面，就能打印一张对决小票。新版本生成的对决码，需要用新版本做的回顾才能接收。

## 统计范围

- **仅限这台电脑上的日志：** Pi、Claude Code、Codex、Antigravity、Kiro（估算值）、Gemini CLI、Qwen Code、Kimi、Amp、Droid、GitHub Copilot CLI、Grok Build、OpenClaw、Cline、Roo Code、Codebuff、OpenCode、Kilo、Goose、Hermes Agent 和 ZCode。这些工具会删除旧日志，因此较早的月份可能缺失。Claude Code 默认在 30 天后删除对话记录；更早的日子取自它自己的每日汇总，缓存 token 按估算分摊。移动过位置的日志文件夹（`CLAUDE_CONFIG_DIR`、`CODEX_HOME`、`PI_CODING_AGENT_DIR`）也能找到。用其他厂商模型的 Claude Code，或用 Bedrock、Vertex 模型名的 Claude Code，也会统计。
- **已用真实日志试过：** Pi、Claude Code、Codex、Antigravity、Kiro、Cursor CSV 和 Grok Build。其余的根据公开的格式编写，并用虚构的日志测试过。如果哪个数字看起来不对，请提交 issue。
- **能识别但不统计：** Aider、Continue、Zed、Windsurf、Junie、Augment、Trae 和 Warp。Node 太旧而读不了的日志，会被列为未统计。
- **Cursor 和 Grok Bot** 不在电脑上保存用量。请你的助手加入 Cursor，它会说明该下载哪个 CSV。
- **Token** 包含缓存读取，往往占总量的 90% 以上。
- **模型：**只显示公开的知名模型名称。其他名称（例如公司内部模型）会被隐藏，但其 token 仍会计入。
- **代码**按你今年自己的提交计算，不含 lock 文件和自动生成的文件。仓库在主目录之外时，请告诉你的助手（`--root <文件夹>`）。
- **年份：**按整年统计。一月份统计的是去年，除非去年没有任何记录。
- **API 价格**只是估算，并非你实际支付的金额。价格来自 [models.dev](https://models.dev)（截至 2026-12-28），少数来自 Anthropic 的价格页；Pi 使用它自己记录的费用。超过模型上限的长提示会按更高的价格计算。一小时和 12 小时的缓存写入没有按更高价格计算，所以数字可能略低。只有至少 60% 的 token 有价格时，才会显示这张卡片。
- **你做过的事和你最常说的话**只读取 Pi、Claude Code 和 Codex 的对话。

## 隐私

- 统计在你的电脑上完成。没有使用数据收集，我们也不运营任何服务器。
- 只有你同意后才会分析对话。届时，你输入的内容会发送给你的助手正在使用的模型。链接、数字、街道地址、涉及机密的消息以及带敬称（님、씨）的韩文名字会先被去除，但其他名字可能会保留。助手读过的内容会留在它自己的会话历史里。
- 卡片绝不会显示提示词、文件路径、仓库名或账号名。同意分析后，会显示工作类型、“继续”之类的常用回复以及次数。
- 分享链接把卡片上的数字放在 `#` 之后，浏览器不会把这部分发送给服务器。任何拿到链接的人都能看到这些数字，而且链接发出后无法撤回。来自对话的卡片不会包含在内。

## 更新或移除

```bash
npx skills update ai-recap -g
npx skills remove ai-recap -g
```

```bash
pi update git:github.com/AgwaB/ai-recap
pi remove git:github.com/AgwaB/ai-recap
```

生成的回顾保存在 `~/ai-recap-<年份>/`，只有你能读取。如需一并移除，请删除该文件夹。

## 须知

- Codex 会请求在沙盒之外运行，因为这条命令要写入你的主目录并打开一个文件。不会启动任何服务。请允许，否则卡片无法打开。
- 已在 macOS、Windows 11 和 Debian 12 上测试。
- 测试用 `npm test` 运行，GitHub Actions 会在 macOS、Windows 和 Linux 上运行它们。
- 想要在自己的 GitHub Pages 上发布页面，请告诉你的助手。它会使用你的 [GitHub CLI](https://cli.github.com) 登录（`gh auth login`），并在发布前告诉你哪些内容会公开。
- 想再次查看回顾，请打开 `~/ai-recap-<年份>/recap.html`。
- 不使用助手时：`node scripts/recap.mjs`

## 许可证

代码：[MIT](LICENSE)。字体（仅含部分字符）：Black Han Sans、Pretendard 和 Nanum Gothic Coding，采用 SIL Open Font License 1.1。价格数据以及从其他工具学到的内容见 [THIRD_PARTY.md](THIRD_PARTY.md)。
