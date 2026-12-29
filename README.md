# 拾话 · Shihua

**[直接试用 8 段示例](https://luoqichen777.github.io/shihua/#demo) · [导入自己的文件](https://luoqichen777.github.io/shihua/) · [下载离线版 ZIP](https://github.com/luoqichen777/shihua/releases/download/v1.1.0/Shihua-v1.1.0.zip) · [反馈使用体验](https://github.com/luoqichen777/shihua/issues/1)**

在一处搜索 **Codex、Claude Code、DeepSeek Harness（DSH）、Gemini 和 Meta Muse** 的聊天记录。换了电脑、改了项目名，或想把之前的工作带到另一个 AI？打开本地日志或导出包，找到原话，挑出几条消息就能接着聊。

Shihua is an offline, single-file chat viewer for Codex, Claude Code, DeepSeek Harness (DSH), Gemini Apps / CLI and Meta Muse / Muse Code. Search across folders, compare diverging backups, export Markdown, and pick messages to continue work in a new chat. The interface is in Chinese. Your logs stay in the browser. Deleted transcripts cannot be restored.

Try **试用示例** with sample conversations, or unzip the release and open `Shihua.html` offline. No installation or API key required.

![拾话的导入页](docs/start.png)

## 三分钟试用

1. 在线打开试用页，或解压离线版并用桌面版 Edge 或 Chrome 打开 `Shihua.html`。敏感日志建议断网后用离线版打开。
2. 点「试用示例」。打开「旅行相册」这条会话，点「比对版本」。同一会话有一个四条消息的早期副本，另两份从第 5 条开始分叉。试试搜索「打印版」。
3. 用消息旁的书签挑选想带走的内容。点「接着聊」，选择已标记的消息，检查并编辑文字，复制到一个新对话。自动摘录保留原话，不调用模型。
4. 「导出 MD」保存当前版本。「导出结果」把匹配的记录打包成 ZIP。每个 Markdown 文件包含选中版本的全部可读消息。书签只用于交接。
5. 退出示例，导入自己的目录。可以重复导入旧硬盘、归档或本机的备份。示例与自己的日志分开处理。

**试完了，找到想要的对话了吗？** 可在 [试用反馈帖](https://github.com/luoqichen777/shihua/issues/1) 选一个表情反馈结果，也可 [单独报告问题](https://github.com/luoqichen777/shihua/issues/new?template=feedback.md)。GitHub 上的反馈公开可见。请勿上传对话原文、日志、私有路径或含密钥的截图。

## 如何导入

首页提供各来源的导入指南。可以把多个来源一起拖进来，按来源筛选，再搜索关键词。若手头只有聊天原文，点「粘贴对话」，选择来源，核对识别出的提问和回复数量。也可以选择「保留整段原文」。

| 来源 | 拾话可以打开的文件 |
| --- | --- |
| Codex、Claude Code | 会话目录中的 `.jsonl`、`.ndjson` |
| [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) | 直接选择 `.dsh/sessions` 中的 `session.v4.jsonl.zstd`，或导入 `/export` 的 ZIP 和主会话 JSONL |
| [Gemini 桌面版和网页版](https://support.google.com/gemini/answer/16920332?hl=zh-Hans) | 在 [Google Takeout](https://takeout.google.com/) 取消全选，勾选「我的活动记录」，在其中只选「Gemini 应用」。活动格式选 **JSON**，导入下载的 ZIP 或 Gemini Apps 下的 `MyActivity.json` |
| Gemini CLI | 各项目 `chats` 目录中的 `session-*.json` 或 `session-*.jsonl` |
| [Meta Muse](https://www.meta.com/help/superintelligence/2225571704857152/) | 在 Settings → Data controls → Download your Muse data 下载导出包。选择 ZIP 或其中的 `Conversation with Muse AI…txt`。也能识别部分带 Muse 来源标记的 JSON |
| Muse Code | 选择会话目录或其中的 `session.jsonl` |

拾话只读取你选择的文件和粘贴的文字，无需登录或提供 API 密钥，不会自动同步账号或读取桌面端受保护的缓存。Gemini 导出有时只含提问，缺少回复时请查看「导入报告」。没有会话 ID 的活动会分别列出。

## 常见目录

| 内容 | Windows | macOS / Linux |
| --- | --- | --- |
| Codex 会话 | `%USERPROFILE%\.codex\sessions` | `~/.codex/sessions` |
| Codex 归档 | `%USERPROFILE%\.codex\archived_sessions` | `~/.codex/archived_sessions` |
| Claude Code | `%USERPROFILE%\.claude\projects` | `~/.claude/projects` |
| DSH | `%USERPROFILE%\.dsh\sessions` | `~/.dsh/sessions` |
| Gemini CLI | `%USERPROFILE%\.gemini\tmp` | `~/.gemini/tmp` |
| Muse Code | `%USERPROFILE%\.local\share\muse\sessions` | `~/.local/share/muse/sessions` |

自定义数据目录、WSL 和远程环境的文件位置可能不同。选择实际保存日志的目录即可。建议只选择相关的会话子目录。浏览器选择文件夹时可能提示“上传”，本页面仅在本地处理。

## 使用细节

- 按 `/` 聚焦搜索。可查原话、项目路径、标题、文件名和会话 ID。点击筛选按钮可指定项目、状态和本地日期。日期按最后一条带时间的记录筛选。
- 标题重名不会导致会话被合并。仅同一来源且会话 ID 相同的日志参与比对。逐条按角色及正文计算相同前缀，定位首处差异。不会写回原始文件或自动拼接分支。
- 同一会话的角色及可见正文全部相同时，折叠为一份，保留所有文件路径、标题与项目名用于查找。显示时间、行号和导出内容取第一份。没有 ID 的日志独立列出。
- 在「来源」中核对文件与会话 ID。文件路径相对于选中的目录。「导入报告」标注损坏行、超长行、未识别记录及重复副本。
- 导出 ZIP 默认含所有匹配的版本。取消勾选时每个会话导出匹配记录中消息最多的版本。同名文件追加编号。ZIP 采用不压缩的 UTF-8 文件名格式。
- 交接文字默认保留首个需求和最近消息，也可用书签限定范围。自动摘录不超过 6000 个 UTF-16 码元，省略处有标记。手动编辑的内容可另存为文本。

## 支持范围与隐私

在线试用页由 GitHub Pages 提供。应用不上传日志，不包含第三方统计、应用遥测或持久化数据库。解析在浏览器的工作线程中进行。页面把日志作为文字显示，正文中的 HTML 和链接不会在这里执行或打开。清空、刷新或关闭页面后，要重新选择文件。已保存的下载文件和剪贴板内容仍然存在。

- 支持常见 UTF-8 会话日志。一份导出文件可以包含多段对话。Gemini 活动按时间排序，命令行日志按记录顺序解析。优先保留可识别的用户和助手文本，过滤系统、推理、工具及部分自动生成的上下文。识别基于已知字段，格式变化时可能遗漏、重复或混入额外文字。
- 无法从已删除、仅在云端或未记录的内容中恢复对话。不会修改客户端索引，不能重建应用内的原始会话状态。单文件内的复杂分支按写入顺序展示。工具输出、附件和图片不属于文字导出的范围。
- ZIP 支持未加密的普通 ZIP32，压缩方法为存储或 Deflate。最多读取 1000 个匹配文件，单个解压后不超过 128 MiB，合计不超过 256 MiB。遇到大包、分卷或不同文件名时，请先解压再单独选择日志。这里只读取对话导出包，拾话生成的 Markdown ZIP 可用文本编辑器查看。
- Gemini JSON 上限 128 MiB，Muse JSON 上限 64 MiB，DSH 压缩日志展开上限 512 MiB。逐行读取时跳过超过 8 MiB 的行。每页可保留的文字预算约为 4800 万个 UTF-16 码元，每条消息另计 60 个单位。同一批中副本也占读取预算。大目录建议按月分批导入并导出。导出包需要额外内存。
- 导出的 Markdown 和交接文字保留原文。原文可能含个人信息、代码、命令或外链。在分享、交给其他模型或用外部软件打开前请先核对。

## 需求依据

- 2026 年 11 月，用户报告迁移到 WSL 后，四个项目显示没有对话，仍能定位到 47 条可读的 Windows 会话记录。[Codex #62735](https://github.com/openai/codex/issues/62735)
- 2026 年 10 月，另有用户报告 Windows 更新后聊天列表清空，本地日志尚在。[Codex #50010](https://github.com/openai/codex/issues/50010)
- 2026 年 8 月，Claude Code 用户报告改项目文件夹名导致旧记录不可见。[Claude Code #86713](https://github.com/anthropics/claude-code/issues/86713)
- 有用户反馈超长对话通过剪贴板复制到 Word 时可能崩溃，希望直接导出 Markdown。[Codex #26740](https://github.com/openai/codex/issues/26740)

拾话是独立项目，与上述产品及厂商没有隶属关系。DSH 解压使用 [fzstd 0.1.1](https://www.npmjs.com/package/fzstd/v/0.1.1)，加入工作线程封装和内存限制。MIT 许可及作者声明保留在 [src/fzstd.js](src/fzstd.js) 和构建后的 HTML 中。

## 构建与验证

最终 HTML 无运行依赖。源码包使用 Node.js 24 构建。以下命令在解压目录运行。

```sh
node build.cjs
node --test test/*.test.cjs
```

构建脚本把 src 内的 HTML、CSS、SVG 和 JavaScript 合到当前源码目录下的拾话.html。直接下载 GitHub 源码包的用户也可以打开 `docs/index.html`。维护者用 `node build.cjs docs/index.html` 同步在线版。

浏览器回归测试另需 Playwright 和已安装的 Edge。用合成日志生成约 60 MiB 的测试目录。生成器不会覆盖已有文件，只需生成一次。

```sh
node test/fixtures.cjs fixtures
npm install --no-save --package-lock=false playwright@1.62.1
node test/browser.cjs
```

测试环境为 Windows、Node.js 24.24、Edge 159 和 Playwright 1.62.1。浏览器用离线模式打开本地 HTML，剪贴板调用由测试替身接收，避免覆盖用户剪贴板。可用环境变量 BROWSER 指定另一个已安装的 Chromium 浏览器通道。

- 54 项单元测试覆盖五种来源、跨块字符、损坏记录、Zstd 多帧解压、ZIP 校验、版本比较、检索和导出。
- 浏览器流程覆盖文件夹选择、拖入 81 份文件、混合导出包、粘贴对话、书签、重复备份、筛选、编辑、下载、清空、重载以及 320 至 1366 像素宽度。
- 大样本含 512 条消息与大量工具记录，约 50 MiB。另有损坏的尾行和 9 MiB 单行测试。全部使用虚构数据，未读取用户的真实日志。
