# <img src="../addon/content/icons/svreader.svg" height="32" align="center" /> Split-View Reader（分屏阅读器）

[![zotero target version](https://img.shields.io/badge/Zotero-8%2F9%2F10-green?style=flat-square&logo=zotero&logoColor=CC2936)](https://www.zotero.org)
[![Using Zotero Plugin Template](https://img.shields.io/badge/Using-Zotero%20Plugin%20Template-blue?style=flat-square&logo=github)](https://github.com/windingwind/zotero-plugin-template)

[English](../README.md) | [简体中文](./README-zhCN.md)

---

**Split-View Reader（分屏阅读器）** 是一款适用于 [Zotero 8/9/10](https://www.zotero.org/) 的插件，支持并排阅读相同或不同的 PDF，并提供可选的主视图操作同步。

<p align="center">
  <img src="example.png" width="1500" alt="示例" />
</p>

## 功能特性

- **分屏模式**：在两个并排的窗格中同时查看相同/不同的 PDF 文档
- **同步滚动/缩放**：只要设置了主视图，通过工具栏按钮或鼠标滚轮操作时，从动视图就会跟随主视图进行滚动和缩放
- **独立导航**：取消主视图即可关闭同步，并让两个窗格完全独立导航
- **无缝集成**：与 Zotero 阅读器界面自然融合

## 安装方法

1. 从 [Releases](https://github.com/zerolfl/zotero-split-view-reader/releases) 下载最新的 `.xpi` 文件
2. 在 Zotero 中，点击 `工具` → `插件`
3. 点击齿轮图标，选择 `Install Plugin From File...`
4. 选择下载的 `.xpi` 文件

## 使用方法

### 通过命令面板快速启动

按设置的快捷键（默认为 `Shift + P`）打开插件命令面板：

- **在 Zotero 阅读器中打开**：打开单个 PDF；若已在普通阅读器或分屏中打开，直接切换到已有标签页。
- **在分屏视图中打开**：选择 PDF 进入分屏；若该 PDF 已在分屏中打开，直接切换到已有分屏。

可在 `编辑` → `设置` → `Split-View Reader` → `快捷键` 中修改绑定。

<p align="center">
  <img src="command-example.png" width="650" alt="命令面板" />
</p>

### 分屏工具条

将鼠标移到分界线上的工具条，或按 `Tab` 聚焦其中的按钮。

<!-- 请将截图保存到 doc/split-toolbar.png -->
<p align="center">
  <img src="split-toolbar.png" width="650" alt="分屏工具条" />
</p>

默认从上到下依次为：

- **整个标签页**：**交换 PDF**、**分离视图**。
- **左 / 右窗格**（点击对应半区）：
  - **更换 PDF**：替换该窗格中的 PDF。
  - **匹配视图**：将该窗格的位置和缩放匹配到另一侧。
  - **主视图**：设为同步主视图；再次点击已选中的半区可取消同步。
  - **关闭视图**：关闭该窗格，并保留另一侧的位置和缩放。
- `Ctrl + 鼠标滚轮` 仅对当前窗格独立缩放，不会触发同步。

### 设置

点击 `编辑` → `设置` → 点击 Split-View Reader 进行配置：

- **跟随鼠标焦点切换主视图**：启用后，在已有主视图时，点击另一侧视图会将主视图切换到该侧
  > 如果当前没有主视图，焦点变化不会重新创建主视图；如需重新开启同步，请使用工具条上的 **设为主视图**。
- **Show Split Tabs as**：选择分屏标签页标题的显示方式，不影响普通 Zotero 标签页。
- **外观设置**：按 PDF 可用阅读区百分比调整工具条偏移（自动限位以避开顶部工具栏），可在预览中拖动整行调整按钮顺序或恢复默认。

<p align="center">
  <img src="svreader-setting-zhCN.png" width="700" alt="设置" />
</p>
