# Feathermark · 羽墨

> 一个轻量级 Obsidian 风格 Markdown 阅读器

![Feathermark](logo.png)

**Feathermark** 是一个基于 **Tauri 2 + Svelte** 构建的 Windows 桌面 Markdown 阅读器。可以打开单篇笔记或整个 Obsidian 笔记库，阅读公式、Mermaid 图表、Callout 和双链笔记。

不内置编辑功能——可一键跳转 VSCode / Notepad++ 等外部编辑器。

[English](README.md)

---

## 📦 下载安装（Windows x64，v0.1.7）

| 文件 | 说明 |
|------|------|
| [标准安装版（EXE）](https://github.com/RRokos/feathermark/releases/download/v0.1.7/Feathermark_0.1.7_x64-setup.exe) | 推荐日常使用。安装后可在 Windows 中将 Feathermark 选为 Markdown 文件的默认应用。 |
| [MSI 安装版](https://github.com/RRokos/feathermark/releases/download/v0.1.7/Feathermark_0.1.7_x64_en-US.msi) | 适合通过 Windows Installer 统一部署。 |
| [便携版（EXE）](https://github.com/RRokos/feathermark/releases/download/v0.1.7/Feathermark.exe) | 下载后直接运行。 |

[最新版本与更新说明](https://github.com/RRokos/feathermark/releases/latest)

---

## 📖 使用指南

### 基本操作

| 操作 | 方法 |
|------|------|
| 打开文件夹 | 点击 **📂** 按钮，或欢迎页的 **Open Folder** |
| 打开文件 | 在左侧目录树中点击 `.md` 或 `.markdown` 文件 |
| 返回首页 | 点击标题栏 **←** 按钮 |
| 切换主题 | 点击 **🌙** / **☀️** 按钮 |

### 搜索

| 操作 | 方法 |
|------|------|
| 全文搜索 | 左侧搜索框输入关键词，或按 **Ctrl+Shift+F** |
| 文档内搜索 | 按 **Ctrl+F**，输入关键词，Enter 下一个 / Shift+Enter 上一个 |
| 清除搜索 | 点击 ✕ 或按 **Esc** |

全文搜索会在已打开的笔记库中查找 `.md` 和 `.markdown` 文件，最多显示 100 行匹配结果，跳过大于 10 MiB 的文件。

### 外部编辑器

1. 点击 **⚙️** 打开设置
2. 在 **External Editor** 中选择编辑器（VSCode / Notepad++ / 自定义）
3. 自定义可点击 **Browse** 选择 .exe 文件
4. 保存后，点击 **✏️** 按钮或右键文件选择 "Open in editor"

### 标签页

1. 点击 **⚙️** → 勾选 **Enable tabs** → Save
2. 打开文件会出现标签栏
3. 点击标签切换，✕ 关闭标签
4. 关闭最后一个标签回到欢迎页

### Mermaid 图表

默认图表保持原始大小，超宽时页面可横向滚动。如需自适应宽度：

⚙️ → 勾选 **Fit diagram to text width** → Save

### SVG 渲染

笔记正文中的内联 `<svg>` 默认关闭。要显示内联 SVG，请在设置中勾选 **Enable inline SVG rendering** 并保存。通过 Markdown 图片、`<img>` 或 `![[file.svg]]` 引用的 SVG 图片，以及 Mermaid 图表，都可独立于此开关显示。

### 全应用缩放

| 操作 | 快捷键 |
|------|--------|
| 放大 | **Ctrl/Cmd + `+`** |
| 缩小 | **Ctrl/Cmd + `-`** |
| 重置 100% | **Ctrl/Cmd + `0`** |
| 鼠标调整 | **Ctrl/Cmd + 滚轮** |

范围 **85% – 115%**，步长 5%。也可在 **Settings** 中用滑块调节。

### 多窗口

- 将 Feathermark 设为对应文件类型的默认应用后，在资源管理器中双击另一份 `.md` 或 `.markdown` 文件，会打开新窗口并切到前台。
- 各窗口共享最近打开的文件和笔记库。
- 在左侧目录树右键文件 → **Open in new window**
- 每个窗口独立文件监听，关闭窗口自动清理资源

### 双链跳转

- 点击 `[[链接名]]` 自动跳转到对应文件
- 用 **Open Folder** 打开笔记库后，会先从当前笔记所在目录查找，再从库的根目录查找。`[[笔记名]]` 还会在库的其他目录中按文件名匹配。`[[子目录/笔记名]]` 按指定路径查找。
- 找不到的链接会显示 "not found in vault" 提示

---

## ✨ 支持的语法

| 语法 | 示例 |
|------|------|
| 数学公式 | `$E=mc^2$` 和 `$$\int_0^1 x dx$$` |
| Mermaid 图表 | 将代码块的语言标记为 `mermaid`，图表会跟随阅读器的明暗主题 |
| Callout | `> [!note]`、`> [!warning]` 等 28 种类型，支持嵌套和自定义标题 |
| 双链 | `[[页面名]]`、`[[页面\|别名]]`、`[[页面#标题]]`、`[[#当前文档标题]]` |
| 嵌入 | `![[图片.png]]`、`![[笔记.md]]`、`![[图片.png\|200x100]]`（尺寸）、`![[图片.png\|替代文本]]` |
| 脚注 | `[^1]` 引用（可点击跳转）+ `[^1]: 定义` |
| 标签 | `#tag`、`#nested/tag`（行内代码和 SVG/style 块内不处理） |
| 任务列表 | `- [x] 已完成`、`- [ ] 待完成` |
| Frontmatter | YAML 属性显示在文档顶部，支持 `tags`、`aliases` 等列表 |
| 代码高亮 | ` ```python` 等带语言标记的代码块 |
| 代码块 fence | 支持 tilde (`~~~sql`) 和多反引号（5+ 反引号包裹 3 反引号内容） |

---

## ⌨️ 快捷键

| 快捷键 | 功能 |
|--------|------|
| Ctrl+F | 文档内搜索 |
| Ctrl+Shift+F | 全文搜索（聚焦左侧搜索框） |
| Ctrl/Cmd + `+` / `-` / `0` | 放大 / 缩小 / 重置缩放 |
| Ctrl/Cmd + 滚轮 | 鼠标滚轮缩放 |
| Esc | 关闭搜索条 / 设置窗口 |

### ⚙️ 设置面板

- **External editor** — 默认 Notepad，可换 VS Code、Notepad++ 或任意 `.exe`
- **Tabs** — 开启后顶部显示浏览器风格标签栏
- **Mermaid fit** — 图表自适应文字宽度 / 保持原始大小横向滚动
- **SVG rendering** — 显示正文中的内联 `<svg>`，默认关闭
- **UI scale** — 85% – 115%，步长 5%（与 Ctrl/Cmd +/-/0 快捷键同范围）
- **Accent color** — 12 个预设或自定义取色
- **Reset Defaults** — 恢复设置面板中的默认选项，并保留最近打开的文件和笔记库。

设置面板内容区可滚动，矮视口下也能访问全部选项。

---

## 🛠️ 从源码构建

Windows 构建已使用 Node.js 24.16 和 Rust 1.97（MSVC 工具链）验证。

```bash
git clone https://github.com/RRokos/feathermark.git
cd feathermark/mdreader
npm ci
npm run tauri build    # 打包
```

打包产物在 `src-tauri/target/release/bundle/` 下。

开发模式：

```bash
npm run tauri dev      # 开发模式（热重载）
```

运行测试：

```bash
npm test           # Vitest 回归测试
npm run test:smoke # Markdown 样例冒烟测试
npm run check      # svelte-check（类型检查）
npm run build      # 前端生产构建
```

推送到 main 或向 main 提交拉取请求时，GitHub Actions 会运行以上检查（`.github/workflows/ci.yml`）。

在 `mdreader` 目录下运行 `cargo test --manifest-path src-tauri/Cargo.toml --lib --locked`，可在本地执行桌面后端测试。

---

## 技术栈

| 组件 | 技术 |
|------|------|
| 桌面框架 | Tauri 2 |
| 前端 | Svelte (SvelteKit) |
| Markdown 解析 | markdown-it + markdown-it-task-lists |
| 公式渲染 | KaTeX |
| 图表渲染 | Mermaid 11 |
| 代码高亮 | highlight.js |
| HTML 消毒 | DOMPurify |

## 📄 许可证

MIT
