import type { HelpScreenshot, PublicArticle } from './public-help.ts'

const reference = (title: string, href: string) => ({ title, href })
const start = reference('Codex 快速开始', 'https://learn.chatgpt.com/docs/quickstart')
const cli = reference('Codex CLI', 'https://learn.chatgpt.com/docs/cli')
const ide = reference('编辑器扩展', 'https://learn.chatgpt.com/docs/ide')
const windows = reference('Windows 应用', 'https://learn.chatgpt.com/docs/windows/windows-app')
const settings = reference('编辑器设置', 'https://learn.chatgpt.com/docs/developer-settings?surface=ide')
const auth = reference('登录与认证', 'https://learn.chatgpt.com/docs/auth')
const plan = reference('ChatGPT 套餐中的 Codex', 'https://help.openai.com/en/articles/11369540-using-codex-with-your-chatgpt-plan')
const pricing = reference('Codex 套餐与用量', 'https://learn.chatgpt.com/docs/pricing')
const claude = reference('Anthropic · Claude Code 概览', 'https://code.claude.com/docs/en/overview')
const prompts = reference('如何描述任务', 'https://learn.chatgpt.com/docs/prompting')
const practices = reference('Codex 使用建议', 'https://learn.chatgpt.com/guides/best-practices')
const slash = reference('终端命令表', 'https://learn.chatgpt.com/docs/developer-commands?surface=cli')
const editor = reference('编辑器命令表', 'https://learn.chatgpt.com/docs/developer-commands?surface=ide')
const review = reference('代码审查', 'https://learn.chatgpt.com/docs/code-review')
const trouble = reference('常见问题排查', 'https://learn.chatgpt.com/docs/reference/troubleshooting')
const config = reference('配置文件与优先级', 'https://learn.chatgpt.com/docs/config-file/config-basic')
const agents = reference('AGENTS.md 项目说明', 'https://learn.chatgpt.com/docs/agent-configuration/agents-md')
const skills = reference('编写 Skills', 'https://learn.chatgpt.com/docs/build-skills')
const mcp = reference('连接 MCP 服务', 'https://learn.chatgpt.com/docs/extend/mcp')
const docs = reference('OpenAI 文档服务', 'https://developers.openai.com/learn/docs-mcp')
const modes = reference('权限模式', 'https://learn.chatgpt.com/docs/permission-modes')
const approval = reference('沙箱与审批', 'https://learn.chatgpt.com/docs/agent-approvals-security')
const remote = reference('远程连接', 'https://learn.chatgpt.com/docs/remote-connections')
const automation = reference('定时自动化', 'https://learn.chatgpt.com/docs/automations')
const exec = reference('非交互式运行', 'https://learn.chatgpt.com/docs/non-interactive-mode')
const subagents = reference('子代理', 'https://learn.chatgpt.com/docs/agent-configuration/subagents')
const longWork = reference('长任务', 'https://learn.chatgpt.com/docs/long-running-work')
const trees = reference('Git 工作树', 'https://learn.chatgpt.com/docs/environments/git-worktrees')
const phone = reference('手机号验证方式', 'https://help.openai.com/en/articles/8983040-what-does-phone-verification-look-like')
const errors = reference('OpenAI API 错误码', 'https://developers.openai.com/api/docs/guides/error-codes')
const status = reference('OpenAI 服务状态', 'https://status.openai.com/')

const shot = (name: string, width: number, height: number, alt: string, caption: string, format?: 'png'): HelpScreenshot =>
  ({ image: 'codex-' + name, width, height, alt, caption, format })
const section = (title: string, ...paragraphs: (string | HelpScreenshot)[]) => ({ title, paragraphs })
function group(category: PublicArticle['category']) {
  return (slug: string, title: string, answer: string, keywords: string,
    flow: [string, string, string], exampleTitle: string, code: string,
    sections: PublicArticle['sections'], sources: PublicArticle['sources'], nextHelp?: string): PublicArticle => ({
    slug: 'codex-' + slug, category, title, answer, keywords, updated: '2027-01-01',
    steps: { title: '操作顺序', items: flow }, example: { title: exampleTitle, code },
    sections, sources, nextHelp,
  })
}
const intro = group('codex-start')
const work = group('codex-work')
const setup = group('codex-setup')
const fix = group('codex-fix')

export const codexGuides: readonly PublicArticle[] = [
  intro('start', 'Codex 新手图文教程：从空文件夹做出第一个网页',
    '第一次用 Codex，先在电脑上建一个空文件夹，用 ChatGPT 桌面端选择 Codex，打开这个文件夹。试做一张能打勾、能清空的检查表，打开网页就能验收。', '入门 零基础 下载 安装 学习路线 第一个项目',
    ['打开空文件夹', '生成 index.html', '勾选并刷新'], '给 Codex 的第一个任务',
    '请只创建一个 index.html，做一张中文教程发布检查表。\n四项分别是来源授权、操作步骤、链接、标题摘要。\n显示已勾选数，刷新后保留进度，加一个清空按钮。\n不装依赖，不联网。完成后告诉我怎么打开和验证。', [
      section('在哪儿输入这段话', '用自己的账号登录桌面端，在产品选择器里选 Codex。新建本地任务，确认显示的是刚才建的目录，再粘贴上面的要求。若看到文件写入请求，核对目标只有这个目录下的 index.html。'),
      section('怎样知道网页真的能用', '在文件管理器里双击 index.html。依次勾选两项，看看数字是否变成 2/4。刷新后勾选还在，再点清空，确认数字回到 0/4。',
        shot('checklist', 1960, 1252, '发布检查表勾选了来源和操作两项，进度显示 2/4', '成品示例。左侧数字与右侧勾选数应当一致，配色和排版可以不同。', 'png')),
      section('刷新就丢怎么办', '把使用的浏览器、打开方式和复现步骤告诉 Codex。有些浏览器会限制本地文件的存储。让它先确认写入失败还是读取失败，再决定是否改用本地预览服务器。'),
    ], [start, practices], 'codex-prompts'),
  intro('cli', 'Codex CLI 怎么安装？终端登录、版本检查与首次运行',
    '电脑已有 Node.js 和 npm 时，可以通过 npm 安装 Codex CLI。先在终端检查版本，再进入项目目录运行 codex。首次使用按界面提示登录。', '命令行 macOS Linux npm command not found PATH',
    ['检查 npm', '安装并读版本号', '进入目录启动'], '终端命令 · 逐行执行',
    'npm --version\nnpm install -g @openai/codex\ncodex --version', [
      section('先判断哪一步没装好', '第一行找不到 npm 时，先从 Node.js 官方渠道安装带 npm 的版本，重新打开终端。最后一行应返回版本号，截图里的数字只代表拍摄时的版本。',
        shot('version', 1356, 267, '终端执行 codex --version 并列出练习目录内容', '看到 codex-cli 和版本号，说明当前终端找到了命令。', 'png')),
      section('启动前确认当前目录', '在练习文件夹上打开终端，执行 codex。选择 Sign in with ChatGPT 并按浏览器提示完成登录。先问“请列出这个目录的文件，不改动任何内容”。如果列出了不认识的项目，退出并检查路径。'),
      section('安装成功还报 command not found', '重新打开终端。用 npm prefix -g 查看全局安装位置，再用 macOS 或 Linux 的 command -v codex，或 PowerShell 的 Get-Command codex 核对实际命令路径。若在 WSL 内安装，也要在同一个环境启动。'),
    ], [cli, auth], 'codex-login'),
  intro('vscode', 'VS Code 怎么用 Codex？安装扩展、打开侧栏和指定文件',
    '在 VS Code 扩展面板搜索 Codex，核对发布者为 OpenAI。打开项目文件夹和目标文件，登录后从侧栏发任务。选中一段代码可以缩小问题范围。', 'vscode 插件 IDE Cursor Windsurf sidebar 侧边栏',
    ['安装官方扩展', '选中目标函数', '审阅差异'], '选中函数后的提问示例',
    '先告诉我选中函数的文件名和用途。\n找出空数组时返回的值，再给一个可复现的例子。\n先不要改文件。', [
      section('看不到 Codex 图标', '打开命令面板，macOS 按 ⇧⌘P，Windows 按 Ctrl+Shift+P。搜索 Codex 并选择 Open Codex Sidebar。没有对应命令时，检查扩展是否已在当前窗口启用并重新加载窗口。'),
      section('回答指向了另一个同名文件', '用“打开文件夹”选中仓库根目录，关掉无关标签页。在扩展里输入 / 查看是否支持 /ide-context，检查当前上下文，再附上相对路径。远程窗口还要确认当前连接的主机。'),
      section('从解释到修改', '确认函数名和返回值都对，再要求只补一条失败测试。在源代码管理面板展开差异，核对只改了测试文件，再让它修函数并重跑测试。'),
    ], [ide, editor], 'codex-chinese'),
  intro('windows', 'Windows 安装 Codex：桌面端、PowerShell 和 WSL 怎么选？',
    '只想做第一个项目，可以先装 Windows 版 ChatGPT 桌面应用。已有项目就沿用能跑通测试的环境，Windows 原生项目用 PowerShell，Linux 工具链项目再考虑 WSL 2。', '微软商店 Windows 11 WSL2 终端 路径',
    ['找到项目目录', '选定运行环境', '核对工具路径'], 'PowerShell 只读检查 · 已安装 CLI 时使用',
    'Get-Location\nGet-Command codex\ncodex --version', [
      section('走桌面端，不需要先装命令行', '从官方 Windows 安装页进入 Microsoft Store，安装后登录并切到 Codex，选择本地文件夹。商店安装失败时先查看系统版本与组织的商店策略。桌面端能启动和终端能找到 codex 是两项独立检查。'),
      section('怎么判断装到了哪里', 'PowerShell 中看 Get-Command 返回的位置。在 WSL 终端中用 pwd 和 command -v codex 检查。两边看到的主目录、配置和依赖可能不同，在其中一边装好不会保证另一边能直接运行。'),
      section('找不到依赖时先做一次对照', '在平常开发的终端跑一次项目原有测试，再让 Codex 输出工作目录和工具版本。两边对不上，先纠正打开的目录和终端环境，避免在另一份项目里重复装包。'),
    ], [windows, start, cli], 'codex-cli'),
  intro('chinese', 'Codex 怎么设置中文？分别调整界面、回复和项目规则',
    '想看中文菜单，先查客户端语言选项。想让 Codex 用中文解释代码，可以直接在任务里写明。团队需要固定回复习惯时，把规则放进项目的 AGENTS.md。', '汉化 切换语言 中文回复 localeOverride 简体中文',
    ['确认要改哪种语言', '指定输出范围', '新建对话验证'], '可放入 AGENTS.md 的语言规则',
    '用简体中文解释变更和测试结果。\n保留命令、路径、标识符和原始报错，下一行再用中文解释。\n不要翻译用户界面里的现有文案，除非任务明确要求。', [
      section('编辑器菜单还是英文', '在 VS Code 设置里搜 chatgpt.localeOverride。默认跟随编辑器语言，若当前扩展提供语言覆盖选项，可选简体中文后重新打开侧栏。这个设置只影响相应扩展界面。'),
      section('只有部分回答用了中文', '在新对话中让它“解释一条英文错误并原样保留错误文本”。如果输出仍不对，让它列出实际读取的项目说明，检查子目录有没有指定英文输出。'),
    ], [settings, agents], 'codex-agents-md'),
  intro('subscription', 'Codex 订阅怎么选？ChatGPT 套餐、API 计费和额外点数',
    '先确认 Codex 用的是 ChatGPT 登录还是 API 密钥。前者看当前工作区的套餐和用量，后者查 API 项目账单。ChatGPT 订阅不会自动变成 API 余额。', 'Plus Pro Edu 教育版 学生 免费 代充 开通 价格',
    ['查登录方式', '核对工作区权益', '按用量决定'], 'CLI 查看登录方式',
    'codex login status', [
      section('已有会员却看不到功能', '核对浏览器和客户端选中的账号及工作区。学校或公司账号还要确认管理员是否开放 Codex。看到 Edu 名称或使用学校邮箱，都不足以判断个人账号享有哪些权益。'),
      section('额度用完要不要马上升级', '先看用量页给出的限制类型和恢复时间。偶尔有一项急活，核对是否可用额外点数。连续多周都受限，再用自己的消耗记录比较套餐。遇到模型繁忙时，加点数未必有用。'),
      section('付款前保留哪些记录', '核对收款方、续费周期、取消入口和售后范围。第三方渠道的交付与退款由对应商家处理。不要把登录密码、验证码、会话信息或 API 密钥发给他人。'),
    ], [plan, pricing, auth], 'codex-top-up-or-upgrade'),
  intro('vs-claude-code', 'Codex 和 Claude Code 怎么选？用同一个小任务对比',
    '两个工具都能在项目中读代码、改文件和运行命令。选哪个更顺手，可以用同一份代码、同一条需求和同一组测试，对照结果、人工干预和实际用量。', 'Claude Code 对比 区别 编程助手 哪个好用',
    ['准备两份相同代码', '分别运行任务', '按测试结果打分'], '给两个工具的同一份任务',
    '订单用券后满 100 元免运费。请先复现恰好 100 元时多收运费的问题。\n只改运费判断和对应测试，不改依赖。\n报告改动文件、执行的命令和测试结果。', [
      section('控制哪些条件', '从同一 Git 提交建两份干净工作目录，保证依赖版本和权限一致。记录所用模型、入口和时间。一个工具跑完之后，不要把它的修改留给另一个工具。'),
      section('保留一组自己验收的数据', '分别试用券后 99.99、100、100.01 元，还要试用券前满额、用券后不足的订单。检查是否改了无关文件、是否真的跑过测试，以及还需要你补充几次说明。'),
      section('怎么用结果做选择', '如果两边都通过，再比较实际等待时间、审批次数和各自账单。这个小任务只能说明当前项目的表现。需要跨文件重构时，另挑一次真实重构试验。'),
    ], [cli, claude], 'codex-debug'),
  work('prompts', 'Codex 提示词怎么写？用一个复制按钮讲清需求和验收',
    '给 Codex 发任务时，写明改哪里、现在怎样、希望怎样，以及怎样证明改好了。拿检查表的复制按钮来说，最容易漏掉的是浏览器拒绝访问剪贴板时的表现。', 'prompt 模板 需求 描述 指令 前端 开发',
    ['描述当前行为', '写清失败分支', '逐项验收'], '可以直接套用的功能需求',
    '只改 index.html。在清空按钮旁加“复制结果”。\n逐行输出四项，用 [x] 和 [ ] 区分状态。\n复制失败时显示可全选的文本，禁止提示复制成功。\n保留勾选和刷新记忆，说明两种情况怎么测。', [
      section('用一个具体状态替代“好用一点”', '只勾选第二项，再复制到纯文本编辑器。预期有四行，只有第二行显示 [x]。这样能同时发现顺序颠倒、漏掉未勾选项和状态不同步。'),
      section('还要看复制失败时的画面', '在浏览器站点设置中暂时拒绝剪贴板写入，再点复制。确认弹窗里的文本可以手动全选，关闭弹窗后勾选状态还在。测完恢复原来的权限。',
        shot('checklist-copy', 1960, 1252, '手动复制弹窗中列出四行检查结果，第二行已打勾', '失败分支示例。用户仍能拿到全部结果。', 'png')),
    ], [prompts, practices], 'codex-plan'),
  work('plan', 'Codex Plan 模式怎么用？先看改动计划再开始写代码',
    '要改动多处文件，或需求里还有容易误解的条件，可以在 Codex CLI 输入 /plan 进入规划模式。先对齐范围和验收用例，确认方案后再切到执行。', '计划模式 方案 切换 开始实施',
    ['输入 /plan', '确认边界条件', '分步实施'], '进入规划模式后的提问',
    '先读结算页、运费函数和测试，暂不写文件。\n列出满额判断发生在用券前还是用券后。\n给出最小改动方案、涉及文件、验证命令和待确认问题。', [
      section('计划里要找哪一句', '如果方案只说“修复满额逻辑”，追问“原价 110 元，用券后 100 元，要不要付运费？”再问 99.99 元的情况。让它把两条预期写进验收用例。'),
      section('什么时候开始实施', '文件范围和用例确认后，使用界面上的实施选项或切回执行模式，先补失败测试再改判断。输入 / 看不到 /plan 时，也可以用只读模式要求先输出方案，具体可用命令以当前入口为准。'),
    ], [slash, practices], 'codex-debug'),
  work('debug', '用 Codex 调试和审查代码：复现、修复、回归测试',
    '把能触发问题的输入和实际结果交给 Codex，先跑出失败，再修复并复跑同一组数据。用 /review 审查差异，可以再检查一次边界条件和意外改动。', 'debug bug review 代码审查 测试 报错 修复',
    ['重现失败', '修最小范围', '重跑并审查'], '调试任务示例',
    '规则是用券后满 100 元免运费，否则收 8 元。\n请先测实付 99.99、100、100.01 元，保留失败输出。\n定位原因，修复后重跑原测试，列出修改前后的实际运费。', [
      section('只在正好 100 元时失败', '低一分钱和高一分钱都正确，优先检查相等时走了哪个分支。也要核对金额单位和舍入时机，不要只凭结果就替换比较符。',
        shot('shipping', 1236, 1067, '运费测试第一次在实付 100 元时多收 8 元，第二次三项通过', '本地演示的两轮输出。图中脚本和文件仅属于示例项目。', 'png')),
      section('用审查补上容易漏的用例', '在 Git 项目里输入 /review，选择未提交改动。再问“原价 109 元、优惠 10 元时呢？”预期实付 99 元仍收运费。检查修复是否错误地改用了原价，或删掉了原有断言。'),
    ], [review, slash], 'codex-commands'),
  work('commands', 'Codex 命令速查：/status、/diff、/review 和 /resume 在哪用？',
    '终端提示符后运行 codex 启动程序，进入交互界面后再输入斜杠命令。输入一个 / 就能查看当前版本支持的命令。编辑器里的列表可能不同。', 'slash 指令 快捷键 /model /new /compact /permissions /init',
    ['终端启动', '输入 / 查命令', '选择对应操作'], '从系统终端找回旧会话',
    'codex resume', [
      { ...section('已经在 Codex CLI 里时', '下面每次只选一个命令。切换模型、权限前，先看当前状态，注意工作区的限制。'),
        checklist: { columns: ['目的', '交互命令'], rows: [
          ['看状态或选择模型', '/status 或 /model'], ['检查当前授权', '/permissions'], ['看文件差异或发起审查', '/diff 或 /review'],
          ['压缩当前对话或另开任务', '/compact 或 /new'], ['继续之前的任务', '/resume'], ['生成项目说明草稿', '/init'],
        ] } },
      section('为什么在 PowerShell 里提示找不到 /status', '此时你还在系统终端。先运行 codex，等看到输入任务的区域再输入 /status。使用编辑器扩展时，到扩展侧栏输入 /，不要把整张 CLI 表粘进去执行。'),
    ], [slash, editor, cli], 'codex-context'),
  work('context', 'Codex 上下文满了怎么办？/compact 压缩与新对话交接',
    '继续同一项工作时，可以先保存关键结论，再用 /compact 压缩当前会话。需求已经换了，就用 /new 新开任务，只带上必要文件、限制和未完成事项。', 'context window 上下文窗口 token 记忆 压缩',
    ['保留状态', '压缩或新开', '核对后继续'], '压缩前的交接请求',
    '请写一份简短交接记录，包括目标、已改文件、尚未解决的问题、最后一条测试命令和实际结果。\n标明哪些结论只是推测。不要包含凭据或整段日志。', [
      section('压缩后如何检查有没有漏条件', '让它重新读相关文件，再复述一条最容易被忘记的规则，例如“免运费按用券后的金额判断”。如果回答含糊，补上对应测试，别把整个历史日志重新贴回去。'),
      section('什么时候该开新对话', '从修运费切到改首页排版，旧的金额规则只会占用空间。新会话仍可能读到工作目录里的改动，开始之前先看 Git 状态。压缩不会清空磁盘文件，也不会重置套餐用量。'),
    ], [slash, longWork], 'codex-archive'),
  work('archive', 'Codex 对话归档后去哪找？恢复聊天与继续 CLI 任务',
    '归档会把会话移出常用列表。桌面端先到设置里的已归档聊天查找，CLI 先区分普通历史与已归档会话。恢复对话后，仍要核对项目文件是否有变化。', '找回 历史记录 archived chats unarchive 恢复会话',
    ['核对账号和项目', '找到已归档聊天', '取消归档后继续'], 'CLI 取消归档前先查看当前版本的参数',
    'codex unarchive --help', [
      section('桌面端找回归档记录', '在原来的账号和工作区打开设置，找到 Archived chats，按对话标题和时间定位，选择取消归档。若找不到，确认当时用的是哪台设备及哪个工作区。删除和归档的恢复方式不同。'),
      section('命令行里怎样继续', '普通历史用 codex resume 打开选择器。支持归档命令的版本可使用 codex unarchive <SESSION>，把整个占位符换成对应的会话标识。若提示未知命令，先看 codex --help。'),
      section('对话恢复了，代码却对不上', '核对当前分支、工作树和最后一次提交。归档操作不会给代码做备份，需要找回文件时应从版本历史或本地备份查起。'),
    ], [trouble, slash, cli], 'codex-long-tasks'),
  work('quality', 'Codex 回答变差、漏改文件？用同一条测试定位原因',
    '感觉 Codex “降智”时，先记录模型、工作目录、可读文件和失败用例。用同一条任务做一次对照，更容易分清是上下文缺失、权限受限，还是实现本身有误。', '降智 变笨 偷懒 质量 模型 推理',
    ['固定失败样例', '核对环境', '只改一个条件'], '只读诊断提示词',
    '请指出运费计算的实际入口、对应文件以及支持判断的测试。\n说明哪些文件你无法读取，哪些命令没有运行。\n找不到证据的部分请标成待确认。', [
      section('连文件名都答错', '先检查当前项目和分支，再明确给出相对路径。长对话里可能还留着旧目录信息。用相同模型新开一次对话，只给最小复现和文件路径，看它能否定位正确。'),
      section('文件找对了，测试却没有跑', '查看工具输出里的第一条错误。缺少依赖、等待批准、测试命令选错都可能让验证停下。要求它把“预计能通过”和“已经运行通过”分开写，再核对终端的退出结果。'),
      section('结果仍有差异', '只切换一项设置重新比较，保留任务文本和测试结果。一次对话的好坏无法证明服务端更换了模型。'),
    ], [practices, slash, trouble], 'codex-permissions'),
  setup('config', 'Codex config.toml 在哪里？用户配置、项目配置与生效顺序',
    '用户配置通常在 ~/.codex/config.toml，受信任项目还可以有 .codex/config.toml。改完没有生效时，检查启动参数、项目层级、所选配置档和管理员规则。', '配置文件 路径 profile 覆盖 TOML',
    ['找当前用户目录', '只改一个设置', '新会话核对'], 'TOML 示例 · 在文件顶层设置只读',
    'sandbox_mode = "read-only"', [
      section('先确定改的是哪一份', '只想限制一个仓库，就检查该项目下的 .codex 目录。要改变个人默认值，再看用户配置。设置过 CODEX_HOME 时先确认实际位置。Windows 和 WSL 的用户目录也可能不同。'),
      section('写进文件时注意位置', '先备份原文件。已经有 sandbox_mode 就修改原值，避免重复定义。顶层键放在第一个方括号表头之前，否则有可能被解析进别的配置表。新开会话后用 /status 核对。'),
      section('为什么项目里仍显示别的值', '一般先看本次启动覆盖项，再看受信任项目中更靠近工作目录的配置、所选 profile 和用户默认值。组织强制的限制仍然有效。出现解析错误时按提示的行号检查引号和表头。'),
    ], [config, modes], 'codex-permissions'),
  setup('agents-md', 'AGENTS.md 怎么写？让 Codex 每次都按项目规则工作',
    '把构建命令、允许修改的范围和验收要求写进仓库根目录的 AGENTS.md。某个子目录有不同约定时，在那里补一份更具体的说明。', '项目指令 全局规则 优先级 override /init',
    ['放在仓库根目录', '写可检查的规则', '从目标目录验证'], '示例 · 使用 npm 的项目',
    '# 项目约定\n- 使用 npm，先阅读 package.json 的 scripts。\n- 不手改 dist 目录，不新增依赖。\n- 改动后运行 npm test，报告失败用例和未运行的检查。', [
      section('先确认命令在项目里存在', '检查 package.json。如果实际用的是 pnpm 或测试需要指定包名，就换成项目能跑通的命令。也可用 /init 起草，提交前逐行检查，去掉个人路径和敏感信息。'),
      section('多份说明怎样叠加', '通常先读用户目录 ~/.codex 下的说明，再从仓库根目录走到当前工作目录。靠近工作目录的规则可以细化前面的约定。同一目录优先找 AGENTS.override.md，再找 AGENTS.md。'),
      section('怎样验证子目录规则', '在目标子目录重新启动会话，问“你读取了哪些项目指令文件，改完要跑哪条测试？”再从根目录对照一次。只打开子目录内的文件，未必会改变启动目录。'),
    ], [agents, slash], 'codex-skills'),
  setup('skills', 'Codex Skills 教程：创建第一个 SKILL.md 并测试触发',
    '同一套检查每次都要解释，可以做成 Skill。项目里的技能放在 .agents/skills/技能名/SKILL.md，文件开头写名称和适用场景，正文写具体操作。', 'skill 技能 安装 创建 自定义 $skill-creator',
    ['建技能目录', '写明触发条件', '用正反两例测试'], '文件示例 · .agents/skills/release-check/SKILL.md',
    '---\nname: release-check\ndescription: 用户要求检查发布说明时使用，普通代码解释不使用。\n---\n查看当前变更和发布说明。\n列出遗漏项及对应文件。仅报告，不修改文件。', [
      section('如何主动调用', '保存后在 CLI 里用 /skills 查看当前可用技能，找不到时重新启动会话。输入 $release-check 并要求核对发布说明。也可以先让 $skill-creator 帮你生成草稿。'),
      section('专门测一次不该触发的情况', '新开任务问“解释这个排序函数”。如果它也跑去检查发布说明，收窄 description 里的使用范围。经常生效的仓库约定更适合写进 AGENTS.md。'),
      section('安装外部技能前看什么', '读完说明和附带脚本，确认是否会联网、写入文件或调用其他程序。只启用来源可信且用途明确的技能。'),
    ], [skills, slash], 'codex-mcp'),
  setup('mcp', 'Codex MCP 配置教程：接入 OpenAI 文档并验证检索',
    'MCP 可以让 Codex 调用外部工具。第一次配置可用公开的 OpenAI 文档服务练习，先在系统终端登记服务，再到新会话中验证能否查到文档。', 'MCP server add list 官方文档 工具 连接',
    ['登记文档服务', '查看列表', '实际检索一次'], '终端命令 · 确认没有同名配置后执行',
    'codex mcp add openaiDeveloperDocs --url https://developers.openai.com/mcp\ncodex mcp list', [
      section('列表有名字，怎样证明连通了', '重新打开 Codex，要求“请用 openaiDeveloperDocs 查 AGENTS.md 的加载顺序，给出原文链接”。检查工具调用记录，再打开对应文档核验。列表里的名字只能说明已有配置。'),
      section('连接失败怎么查', '先对照地址和服务名，再核对当前环境是否允许访问该服务。重复添加同名项不会解决网络问题。要撤回这次练习的新增配置，可用 codex mcp remove openaiDeveloperDocs。'),
      section('哪些内容不用交给文档服务', '检索时只写产品名和技术问题即可。避免把公司的源码、客户数据或内部日志作为查询词发给外部服务。'),
    ], [mcp, docs], 'codex-permissions'),
  setup('permissions', 'Codex 权限怎么设置？只读、沙箱、审批和选项锁定',
    '沙箱决定哪些操作能在当前环境中执行，审批规则决定何时需要你确认。无法写文件时先看工作目录、当前模式和具体报错，权限选项锁定则要核对组织策略。', '只读 无法写入 权限被锁 workspace-write sandbox approval',
    ['查当前模式', '核对写入位置', '选择需要的权限'], '只读排查请求',
    '列出当前工作目录、计划写入的相对路径和失败操作。\n区分文件只读、目录超出工作区、等待审批和组织限制。\n先不要修改设置。', [
      section('能解释代码但改不动', 'CLI 用 /status 查看运行信息，用 /permissions 看可选模式。只做分析时保留只读。需要改本地文件时，先确认打开了正确仓库，再按需选允许写入工作区的模式。'),
      section('写入工作区了，为什么仍然要审批', '命令可能要下载依赖，或者向工作区外的缓存目录写入。查看申请里的具体命令、路径和网络目的地，弄清用途后再决定是否批准。'),
      section('选项是灰色的', '组织可以限制可选模式，系统文件权限也单独生效。把工作区名称、目标路径和脱敏错误交给管理员核查。不要为了单次写入关闭所有限制。'),
    ], [modes, approval, config], 'codex-config'),
  setup('remote', '手机怎么远程用 Codex？配对电脑、查看任务和断连排查',
    '支持远程连接的 ChatGPT 桌面端可以把 Mac 或 Windows 电脑配对到手机。任务在电脑上运行，电脑需要保持开机、唤醒、联网并登录正确的工作区。', '远程控制 Mac PC 扫码 手机端 连接电脑',
    ['电脑开启连接', '手机扫码配对', '确认主机与目录'], '配对后的只读验收',
    '请报告当前项目名和工作目录末尾两级，列出最近一次测试结果。\n没有运行记录就说明未知，不要修改文件。', [
      section('在哪儿找到配对码', '电脑上打开 ChatGPT 设置，进入 Connections，找到 Control this Mac 或 Control this PC，选择 Set up 或 Add。用自己的手机按提示扫描电脑上的二维码，确认双方账号和工作区一致。不要分享配对码。'),
      section('手机显示离线', '先检查电脑是否休眠、应用是否退出或账号是否已切换。回到电脑的连接设置查看是否仍启用。没有入口时，核对应用版本和管理员策略。'),
      section('确认操作落在哪台电脑', '在手机上选中配对的主机，发送上面的只读请求，对照电脑上的目录。停用时从连接设置取消配对，尤其是更换设备之前。'),
    ], [remote], 'codex-automation'),
  setup('automation', 'Codex 自动化怎么设置？定时任务与 codex exec 脚本',
    '定时查看项目变化，可以在支持自动化的客户端设置周期任务。已有脚本或持续集成流程时，用 codex exec 执行一次非交互任务，再由现有调度器安排时间。', '定时 计划任务 cron 自动运行 automation CI',
    ['手动试跑', '设频率与目录', '检查首次结果'], '终端示例 · 在 Git 项目内运行一次',
    'codex exec "只读查看最近一次提交，列出受影响模块和建议补测项。没有证据的结论标为待确认。"', [
      section('每天看一次变更摘要', '在自动化入口新建任务，选项目和执行环境，指定每天的运行时间并核对时区。把提示改成“只看过去 24 小时的提交，无提交就写无变化”。保存前手动运行一次。'),
      section('为什么计划到了却没有结果', '本地任务需要电脑和应用在运行，确认目录仍存在、账号仍登录。检查运行历史，区分没有触发、等待授权和执行失败。若只需要工作日运行，记得缩小计划频率。'),
      section('脚本如何取结果', 'codex exec 默认把最终答复写到标准输出，进度写到标准错误。脚本先判断退出码，再处理结果。首次试跑只生成报告，避免把未经复核的内容直接发布。'),
    ], [automation, exec], 'codex-long-tasks'),
  setup('subagents', 'Codex 子代理怎么用？并行排查同一个问题并汇总证据',
    '当几个问题能独立调查时，可以明确要求 Codex 分派子代理。先给每个代理不同的只读范围，最后由主任务核对冲突并给出一个修复建议。', '多智能体 多代理 subagents 并行 协作',
    ['拆独立问题', '分派只读调查', '汇总冲突'], '双人排查示例',
    '请使用两个只读子代理并行排查运费问题。\n一个追踪结算页传入的金额，另一个检查后端计算和测试。\n等两方返回后，按文件、证据、矛盾点汇总。不要改代码。', [
      section('怎么判断拆得对不对', '前端可以独立确认传的是原价还是实付金额，后端可以独立确认计算条件。若第二步必须等第一步生成接口，先串行确定接口再分工，减少返工。'),
      section('两边结论不一致怎么办', '支持的 CLI 中用 /subagents 查看子任务。让主任务用同一个订单样例核对字段名、金额单位和调用路径。最后只让一个任务改同一份文件，统一跑回归测试。'),
      section('哪些任务不值得拆', '改一个变量名通常直接完成即可。每个子任务都可能消耗用量，先限制调查范围和返回篇幅。'),
    ], [subagents, slash], 'codex-long-tasks'),
  setup('long-tasks', 'Codex 长任务怎么跑？用阶段验收和 Git 工作树接续开发',
    '长任务先写清完成条件，把调查、实现和验收分开。需要同时保留手头工作时，可以用独立的 Git worktree。每一阶段都留下能复查的文件和测试记录。', '长时间运行 /goal worktree 中断 断点续做',
    ['定义完成条件', '隔离工作目录', '按阶段验收'], '适合长任务的目标示例',
    '目标是修复用券后的运费计算，三个边界测试都要通过。\n先复现，再修复，最后跑回归。每阶段记录文件、命令和结果。\n若缺少测试数据或需要改数据库，暂停并说明原因。不要发布。', [
      section('开工前记录起点', '用 git status 和 git rev-parse --short HEAD 核对分支与提交。工作树从指定提交开始，原目录尚未提交的改动通常不会自动带过去。先确认新目录也能运行项目测试。'),
      section('怎么防止任务一直跑', '支持 /goal 的入口可用它记录完成条件。同时写清何时停止，例如缺少测试环境就返回所需条件。一次只要求一个能独立验证的结果，定期检查差异和用量。'),
      section('中途断开怎么接上', '回到同一工作树，核对磁盘改动和仍在执行的进程。恢复会话后先复跑最近一次安全的检查，再继续下一阶段。涉及发布或迁移的操作要先确认是否已经执行过。'),
    ], [longWork, trees, slash], 'codex-context'),
  fix('login', 'Codex 登录教程：浏览器授权后如何确认 CLI 已登录？',
    '在终端运行 codex login，选择用 ChatGPT 登录，按浏览器提示授权。回到发起登录的同一个终端，运行 codex login status 检查结果。', 'sign in with ChatGPT 授权失败 登录不上 回调 device auth',
    ['发起登录', '浏览器确认', '回终端查状态'], '终端命令 · 授权完成后再执行第二行',
    'codex login\ncodex login status', [
      section('登录界面应该选哪一项', '打算使用 ChatGPT 套餐时选 Sign in with ChatGPT。跳转后检查账号与工作区，确认请求由自己刚刚发起。界面也可能列出其他登录方式。',
        shot('login', 1674, 818, 'Codex CLI 登录界面里的 Sign in with ChatGPT 选项', '终端界面示例。这里看登录入口，套餐范围请查看当前官方说明。', 'png')),
      section('网页提示成功，终端还在等', '确认发起登录的进程仍在运行。特别是远程终端，电脑上的浏览器和运行 CLI 的主机可能不同。如果账号和组织允许设备登录，可在自己的终端用 codex login --device-auth 按提示操作。设备码仅限本人使用。'),
      section('显示已登录仍无法使用', '核对显示的认证方式，检查工作区权限和服务状态。向支持人员说明操作系统、版本和报错时间即可，避免发送授权链接、验证码或认证文件。'),
    ], [auth, cli, status], 'codex-subscription'),
  fix('phone', 'Codex 提示手机号无效或收不到验证码，怎么检查？',
    '先看页面停在提交号码还是等待验证码。提交时就报错，先核对国家或地区、区号和号码格式。已经发送但没收到，再查接收渠道和重发倒计时。', '手机号无效 短信 验证失败 WhatsApp invalid phone number',
    ['定位报错步骤', '检查区号和渠道', '按页面提示重试'], '向官方支持描述情况的模板',
    '出错入口和设备：\n时间及所在时区：\n出错阶段（提交号码或等待验证码）：\n可选渠道和提示原文（已隐去号码与验证码）：', [
      section('输入号码后立刻出现红字', '核对区号选择框是否已经包含国际区号，按输入框示例填写自己长期控制的号码。不要反复提交相同输入。截图里的备用选项只适用于当时那个页面。',
        shot('phone', 1200, 675, '手机号验证表单出现错误并提供 WhatsApp 相关提示', '先看输入框下方的提示，再判断是否已经进入发送阶段。')),
      section('已经进入等待页面', '核对当前选的是短信还是页面提供的 WhatsApp，检查对应应用的拦截记录。等倒计时结束再试。邮箱验证码与电话验证是不同步骤，不能自行替换。'),
      section('多次失败怎么办', '保留去掉个人信息的错误提示，联系官方支持确认当前账号可用的方式。不要把验证码交给代办人员，也不要使用公开收件箱。'),
    ], [phone, auth], 'codex-login'),
  fix('errors', 'Codex 报错速查：401、403、429、502 和 503 怎么排查？',
    '先记下失败的操作和错误正文，再看状态码。401 常与认证有关，403 需要确认访问限制，429 要区分请求频率和用量，502 或 503 可先查看服务状态。', '错误码 unauthorized forbidden rate limit too many requests gateway unavailable',
    ['记录首条错误', '区分出错服务', '小范围复测'], '故障记录模板',
    '客户端与版本：\n时间和时区：\n失败动作（登录、发送任务或调用工具）：\n状态码与已脱敏的错误原文：\n影响范围（一个项目或多个项目）：', [
      { ...section('先看错误是哪里返回的', '下面是常见排查方向。OpenAI API、公司网关和第三方工具都可能返回相同数字，要结合正文判断。'),
        checklist: { columns: ['看到的提示', '首先核对'], rows: [
          ['401', '在出错的环境检查登录状态或认证配置。'], ['403', '看工作区权限、资源访问范围和网关提示。'],
          ['429', '看正文是否要求等待，或提示额度、账单限制。'], ['502 / 503', '检查服务状态和网关，稍后只重试一次只读请求。'],
        ] } },
      section('为什么聊天能用，某个工具仍报错', '发一条不调用工具的简短请求，再单独检查工具连接。只有外部工具报错时，优先查该服务自己的权限和状态。提交过写入任务的，先核对是否已经生效，避免重复操作。'),
    ], [errors, status, trouble], 'codex-reconnect'),
  fix('reconnect', 'Codex 一直正在重新连接 5/5，出现 403 时怎么办？',
    '5/5 表示这轮重连已到最后一次尝试，原因要看后面的错误正文。若同时出现 403 和 HTML 网页内容，先区分服务异常、工作区权限和网络网关的拒绝提示。', '重连5次 reconnecting 5/5 连接中断 断线 stream disconnected',
    ['保存最后一条错误', '检查服务和登录', '只读复测'], '恢复连接后先确认进度',
    '请先只读检查当前 Git 差异和最近一次测试记录。\n列出中断前已经完成的动作，不要重复运行之前的写入操作。', [
      section('截图里最有用的是哪一行', '先看重连计数下面的状态码。若响应以 HTML 标签开头，说明收到的是网页内容。仅凭这点无法判断是哪一层拒绝了请求。',
        shot('reconnect', 893, 646, 'Codex 显示正在重新连接 5/5，随后返回 403 和 HTML 内容', '本例同时有 403。其他错误码要按各自的提示排查。')),
      section('怎样缩小排查范围', '先看状态页有无对应时段的故障，再核对当前账号、工作区和 CLI 登录状态。如果只有公司网络下的受管设备出现网关提示，把脱敏信息和时间交给网络管理员核查。'),
      section('重连后任务还要不要重新发', '先看本地文件和工具记录。连接中断前写入可能已经成功，等确认缺少哪一步再续做。不要把整页错误响应直接发到公开论坛。'),
    ], [trouble, errors, status], 'codex-errors'),
  fix('capacity', 'Codex 提示 Selected model is at capacity，应该换模型吗？',
    '这条提示表示选中的模型暂时繁忙。任务可以等时稍后再试，急用时查看当前工作区还有哪些可选模型。仅凭这句话不能判断点数是否用完。', '模型爆满 模型繁忙 满载 please try a different model 换模型',
    ['看清错误原文', '核对可用模型', '继续未完成部分'], 'CLI 交互界面 · 打开模型选择器',
    '/model', [
      section('怎么认出容量提示', '示例中明确建议换一个模型。若看到的却是用量上限和恢复时间，先去用量页核实，处理方式不同。',
        shot('capacity', 430, 186, 'Selected model is at capacity 并建议选择其他模型', '本例提示的是当前模型的可用容量。')),
      section('要换还是等', '简单文案或只读检查可以试用列表里的其他可用模型。任务要求固定模型、特定工具或一致的评测条件时，先保存进度再等恢复。多个模型都失败时，查看服务状态。'),
      section('换完后先补一句', '告诉它“先读当前差异，列出还没通过的用例，再从失败处继续”。涉及真实写入时先确认上一次任务是否完成。'),
    ], [slash, status, pricing], 'codex-reset'),
  fix('stuck', 'Codex 卡住不动怎么办？区分等审批、命令阻塞和断线',
    '先看最后一次工具调用。出现批准按钮时检查操作范围，停在终端命令时看是否等待输入或持续运行，显示重连时保留末尾错误。不要连续重复提交同一项任务。', '卡死 转圈 无响应 一直思考 等待 挂起',
    ['找到最后一步', '确认是否仍运行', '从断点继续'], '恢复响应后的检查请求',
    '上次停在测试阶段。请先确认还有没有运行中的命令、已有的文件差异和最后一条输出。\n只报告情况，先不要重复启动测试或开发服务器。', [
      section('停在“等待批准”', '展开请求看它要读写什么、是否需要联网。与任务无关的操作可以拒绝，并让它给出不需要该权限的做法。若只是缺少一个输入，先回答当前问题。'),
      section('终端一直没有退出', '开发服务器和监听模式测试通常会持续运行。看到本地预览地址时先打开检查；需要一次性测试结果时，在项目说明里查找单次运行命令。不要随意结束数据库迁移等写入操作。'),
      section('完全没有新输出', '查看服务状态，记下任务时间和最后的命令。确认没有进行中的写入后，再考虑停止当前任务。重新进入原目录，先检查差异，再继续剩余部分。'),
    ], [approval, trouble, status], 'codex-reconnect'),
]
