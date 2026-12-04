# <img src="addon/content/icons/svreader.svg" height="32" align="center" /> Split-View Reader

[![zotero target version](https://img.shields.io/badge/Zotero-8%2F9%2F10-green?style=flat-square&logo=zotero&logoColor=CC2936)](https://www.zotero.org)
[![Using Zotero Plugin Template](https://img.shields.io/badge/Using-Zotero%20Plugin%20Template-blue?style=flat-square&logo=github)](https://github.com/windingwind/zotero-plugin-template)

[English](README.md) | [简体中文](doc/README-zhCN.md)

---

**Split-View Reader** is a plugin for [Zotero 8/9/10](https://www.zotero.org/) that enables split-view reading same or different PDFs with optional primary-view action sync.

<p align="center">
  <img src="doc/example.png" width="1500" alt="Example" />
</p>

## Features

- **Split-View Mode**: View the same or different PDFs side by side in a single Zotero tab
- **Synchronized Scroll/Zoom**: When a primary view is set, the other pane follows it during scrolling and zooming via toolbar buttons or the mouse wheel
- **Independent Navigation**: Clear the primary view to turn sync off and navigate both panes independently
- **Seamless Integration**: Works naturally within Zotero's reader interface

## Installation

1. Download the latest `.xpi` file from [Releases](https://github.com/zerolfl/zotero-split-view-reader/releases)
2. In Zotero, go to `Tools` → `Plugins`
3. Click the gear icon and select `Install Plugin From File...`
4. Select the downloaded `.xpi` file

## Usage

### Quick Start with Command Palette

Press the configured shortcut (default: `Shift + P`) to open the plugin command palette:

- **Open in Zotero Reader** opens one PDF, reusing its existing reader or split-view tab.
- **Open in Split View** starts the split-view flow, or activates an existing split containing the selected PDF.

Change the shortcut in `Edit` → `Settings` → `Split-View Reader` → `Command shortcut`.

<p align="center">
  <img src="doc/command-example.png" width="650" alt="Command Palette" />
</p>

### Split toolbar

Hover over the divider toolbar or press Tab to focus its buttons. Swap PDFs and Separate Views apply to the whole tab. For Primary View, Change PDF, Match View and Close This View, choose the left or right half to act on that pane. Match copies the opposite pane’s position and zoom. Click the selected Primary half again to turn off sync. Close This View keeps the other pane open with its position and zoom.

Appearance settings let you offset the toolbar by a percentage of the PDF reading area’s width or height. Positive offsets move it right or up, negative offsets move it left or down, and 0% aligns it with the divider and the vertical center of the reading area. Offset inputs stay within the available space, keeping the toolbar below the reader toolbars and inside the reading area.

Drag rows in the toolbar preview under Appearance to change their order. Paired halves move together, and changes apply immediately. Use Reset to default to restore the original order.

- Zooming with `Ctrl + mouse wheel` stays independently controlled in the current view and does not trigger sync.

### Settings

Go to `Edit` → `Settings` → Click Split-View Reader to configure:

- **Follow mouse focus to switch primary view**: When enabled, focus changes can move the primary view between panes that already have an active primary view.
  > If no primary view is set, focus changes do not recreate one; use **Set as Primary View** to enable sync again.
- **Show Split Tabs as**: Choose how split-view tab titles are displayed without affecting normal Zotero tabs.

<p align="center">
  <img src="doc/svreader-setting.png" width="700" alt="Settings" />
</p>
