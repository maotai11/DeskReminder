# DeskReminder

A Windows desktop reminder app that lives in the system tray and fires toast notifications at scheduled times.

> 桌面提醒工具，常駐系統列，到時間跳 Toast 通知。

## Download & Install

Download the latest release from the [GitHub Releases](../../releases/latest) page.

### Option A: Installer (Recommended)
1. Download `DeskReminder Setup x.x.x.exe`
2. Run the installer and follow the prompts
3. Launch from the Start Menu or desktop shortcut

### Option B: Portable
1. Download `DeskReminder x.x.x.exe`
2. Place it in any folder and double-click to run
3. Task data is stored in a `data/` folder next to the exe

## First Launch

- The main window opens automatically on startup
- Closing the window keeps the app running in the system tray (bottom-right corner)
- Right-click the tray icon to quickly add a task or quit
- On first launch, a `data/` folder is created automatically — no setup required

## Basic Usage

| Action | How |
|--------|-----|
| Add task | Type a title in the top bar → click Add, or press Enter |
| Set reminder | Click a task → set time in the right panel → Save |
| Complete task | Click "完成" in the task list |
| Snooze reminder | Click "延後10分鐘" in the toast, or "延後10分" in the task list |
| Filter tasks | Use the left sidebar: Today / Overdue / Has Reminder / Trash |
| Import / Export | CSV export (all tasks) and JSON import (full restore with reminders & checklist) |
| Undo / Redo | Click the Undo / Redo buttons in the toolbar (up to 20 steps) |

## System Requirements

- Windows 10 / 11 (64-bit)
- No Node.js or additional runtime required

## Data Location

| Install type | Data path |
|--------------|-----------|
| Portable (writable folder) | `<exe folder>\data\` |
| Installed in Program Files (no write permission) | `%AppData%\deskreminder\data\` |

Task data (`tasks.json`) and settings (`settings.json`) are stored in the data folder above.
To back up or migrate data, copy the entire `data/` folder.
To do a full restore, use the **JSON import** button in the app — it preserves reminders, checklist items, status, and priority.

## Development

```bash
npm install
npm start           # dev mode (opens Electron window directly)
npm run package:win # build NSIS installer + portable exe → release/
npm test            # run unit tests
```

Built with: Electron 40 · TypeScript · electron-builder
