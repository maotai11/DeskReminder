import { app, BrowserWindow, Menu, Tray, nativeImage, ipcMain, Notification, powerMonitor, crashReporter } from "electron";
import * as fs from "node:fs";
import * as path from "node:path";
import { ClockAnomalyDetector } from "../core/clockMonitor";
import { JsonTaskPersistence } from "../core/persistence";
import { AppSettings, DEFAULT_APP_SETTINGS, JsonSettingsPersistence } from "../core/settings";
import { ReminderNotification, ReminderScheduler } from "../core/scheduler";
import { TaskStore } from "../core/store";
import { CrashWatchdog } from "../core/watchdog";
import { exportTasksToCsv, importTasksFromJson } from "../core/importExport";
import { listCrashDumps, readWatchdogEvents } from "../core/watchdogEvents";

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
const store = new TaskStore();
let scheduler: ReminderScheduler;
let settings: AppSettings = { ...DEFAULT_APP_SETTINGS };
let readOnlyMode = false;
let taskSaveTimer: NodeJS.Timeout | null = null;

const crashWatchdog = new CrashWatchdog();
const clockDetector = new ClockAnomalyDetector(60 * 60 * 1000);

let watchdogLogPath = path.join(process.cwd(), "data", "watchdog.log");
let crashDirPath = path.join(process.cwd(), "data", "crashes");

const e2eLogPath = process.env.DESKREMINDER_E2E_LOG ?? "";
const e2eToastMode = process.argv.includes("--e2e-toast");
const e2eSleepMode = process.argv.includes("--e2e-sleep-stress");
const e2eHibernateProbeMode = process.argv.includes("--e2e-hibernate-probe");
const e2eAutoActionArg = process.argv.find((x) => x.startsWith("--e2e-auto-action="));
const e2eAutoAction = e2eAutoActionArg?.split("=")[1] ?? "";
const e2eCyclesArg = process.argv.find((x) => x.startsWith("--e2e-cycles="));
const e2eCycleMsArg = process.argv.find((x) => x.startsWith("--e2e-cycle-ms="));
const e2eProbeLeadSecArg = process.argv.find((x) => x.startsWith("--e2e-probe-lead-sec="));
const e2eCycles = Number(e2eCyclesArg?.split("=")[1] ?? "5");
const e2eCycleMs = Number(e2eCycleMsArg?.split("=")[1] ?? "5000");
const e2eProbeLeadSec = Number(e2eProbeLeadSecArg?.split("=")[1] ?? "90");

function writeJsonLine(filePath: string, payload: Record<string, unknown>): void {
  if (!filePath) return;
  try {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.appendFileSync(filePath, `${JSON.stringify({ ts: new Date().toISOString(), ...payload })}\n`, "utf8");
  } catch {
    // ignore
  }
}

function requestRelaunch(reason: string, detail: string): void {
  writeJsonLine(watchdogLogPath, { event: "crash", reason, detail });
  if (!crashWatchdog.requestRelaunch(reason)) return;

  app.relaunch({ args: process.argv.slice(1).concat(["--restarted-by-watchdog"]) });
  app.exit(0);
}

process.on("uncaughtException", (error) => {
  requestRelaunch("uncaughtException", error?.stack ?? String(error));
});
process.on("unhandledRejection", (reason) => {
  requestRelaunch("unhandledRejection", String(reason));
});

function canWriteDir(dir: string): boolean {
  try {
    fs.mkdirSync(dir, { recursive: true });
    const p = path.join(dir, ".writable_test");
    fs.writeFileSync(p, "ok");
    fs.unlinkSync(p);
    return true;
  } catch {
    return false;
  }
}

function resolveDataDir(): { dir: string; readOnly: boolean } {
  const exeDir = app.isPackaged ? path.dirname(app.getPath("exe")) : process.cwd();
  const portableDir = path.join(exeDir, "data");
  if (canWriteDir(portableDir)) {
    return { dir: portableDir, readOnly: false };
  }

  const fallback = path.join(app.getPath("userData"), "data");
  if (canWriteDir(fallback)) {
    return { dir: fallback, readOnly: false };
  }

  return { dir: portableDir, readOnly: true };
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    title: "桌面提醒",
    width: 1280,
    height: 820,
    webPreferences: {
      preload: path.join(__dirname, "preload.js")
    }
  });

  mainWindow.loadFile(path.join(__dirname, "../renderer/index.html"));
  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

function publishTasks(): void {
  mainWindow?.webContents.send("tasks:changed", store.listTasks());
}

function publishSettings(): void {
  mainWindow?.webContents.send("settings:changed", settings);
}

function scheduleTaskPersist(persistence: JsonTaskPersistence): void {
  if (readOnlyMode) return;
  if (taskSaveTimer) clearTimeout(taskSaveTimer);

  taskSaveTimer = setTimeout(() => {
    persistence.save(store.listTasks()).catch((err) => {
      new Notification({ title: "桌面提醒", body: `儲存失敗：${String(err).slice(0, 100)}` }).show();
    });
  }, 500);
}

function requireWritable(): { error: string } | null {
  if (!readOnlyMode) return null;
  return { error: "唯讀模式：無法儲存變更" };
}

function focusMainWindow(): void {
  if (!mainWindow) {
    createWindow();
    return;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function completeTask(taskId: string, persistence: JsonTaskPersistence): { ok?: true; error?: string } {
  const err = requireWritable();
  if (err) return err;

  store.completeTask(taskId);
  scheduler.acknowledge(taskId);
  publishTasks();
  scheduleTaskPersist(persistence);
  return { ok: true };
}

function snoozeTask(taskId: string, minutes: number, persistence: JsonTaskPersistence): { ok?: true; error?: string } {
  const err = requireWritable();
  if (err) return err;

  store.snoozeTask(taskId, minutes);
  scheduler.acknowledge(taskId);
  publishTasks();
  scheduleTaskPersist(persistence);
  return { ok: true };
}

function handleToastAction(taskId: string, actionIndex: number, persistence: JsonTaskPersistence, source: string): void {
  writeJsonLine(e2eLogPath, { event: "toast_action", taskId, actionIndex, source });

  if (actionIndex === 0) {
    completeTask(taskId, persistence);
  } else if (actionIndex === 1) {
    snoozeTask(taskId, 10, persistence);
  } else {
    focusMainWindow();
  }
}

function emitReminder(item: ReminderNotification, persistence: JsonTaskPersistence): void {
  const body = item.kind === "summary" ? item.title : `提醒：${item.title}`;
  writeJsonLine(e2eLogPath, {
    event: "reminder_fired",
    kind: item.kind,
    reason: item.reason,
    taskId: item.taskId ?? "",
    triggerAt: item.triggerAt
  });

  if (item.kind === "task" && item.taskId) {
    const notification = new Notification({
      title: "桌面提醒",
      body,
      actions: [
        { type: "button", text: "完成" },
        { type: "button", text: "延後10分鐘" },
        { type: "button", text: "打開編輯" }
      ],
      closeButtonText: "略過"
    });

    notification.on("action", (_event, index) => {
      handleToastAction(item.taskId as string, index, persistence, "os_toast");
    });
    notification.on("click", () => {
      writeJsonLine(e2eLogPath, { event: "toast_click", taskId: item.taskId });
      focusMainWindow();
    });
    notification.show();
  } else {
    const notification = new Notification({ title: "桌面提醒", body });
    notification.on("click", () => focusMainWindow());
    notification.show();
  }

  mainWindow?.webContents.send("reminder:fired", item);
}

function emitMissedCatchUp(now: Date, persistence: JsonTaskPersistence): void {
  const notes = scheduler.bootstrapMissed(now, store.listTasks());
  for (const note of notes) {
    if (note.taskId) {
      store.markReminderTriggered(note.taskId, note.triggerAt);
      scheduleTaskPersist(persistence);
    }
    emitReminder(note, persistence);
  }
}

function triggerE2EToast(persistence: JsonTaskPersistence): void {
  const task = store.createTask({ title: "E2E 通知動作驗證" });
  task.reminderAt = [new Date().toISOString()];
  publishTasks();
  scheduleTaskPersist(persistence);

  const note: ReminderNotification = {
    kind: "task",
    reason: "due",
    taskId: task.id,
    title: task.title,
    triggerAt: new Date().toISOString()
  };

  emitReminder(note, persistence);

  if (e2eAutoAction) {
    const actionMap: Record<string, number> = { complete: 0, snooze: 1, open: 2 };
    const idx = actionMap[e2eAutoAction] ?? 0;
    setTimeout(() => handleToastAction(task.id, idx, persistence, "e2e_auto"), 1200);
  }
}

function triggerE2ESleepStress(persistence: JsonTaskPersistence): void {
  writeJsonLine(e2eLogPath, { event: "sleep_stress_start", cycles: e2eCycles, cycleMs: e2eCycleMs });

  let done = 0;
  const timer = setInterval(() => {
    done += 1;
    const task = store.createTask({ title: `E2E 睡眠補發 ${done}` });
    task.reminderAt = [new Date(Date.now() - 60_000).toISOString()];
    publishTasks();
    scheduleTaskPersist(persistence);

    writeJsonLine(e2eLogPath, { event: "sleep_cycle", cycle: done });
    writeJsonLine(e2eLogPath, { event: "power_resume", source: "simulated" });
    emitMissedCatchUp(new Date(), persistence);

    if (done >= e2eCycles) {
      clearInterval(timer);
      writeJsonLine(e2eLogPath, { event: "sleep_stress_complete", cycles: done });
      setTimeout(() => app.quit(), 2000);
    }
  }, Math.max(1500, e2eCycleMs));
}

function triggerE2EHibernateProbe(persistence: JsonTaskPersistence): void {
  const fireAt = new Date(Date.now() + Math.max(30, e2eProbeLeadSec) * 1000);
  const task = store.createTask({ title: "E2E 真實休眠補發驗證" });
  task.reminderAt = [fireAt.toISOString()];
  publishTasks();
  scheduleTaskPersist(persistence);
  writeJsonLine(e2eLogPath, {
    event: "hibernate_probe_ready",
    taskId: task.id,
    expectedReminderAt: fireAt.toISOString(),
    leadSec: e2eProbeLeadSec
  });
}

function makeTrayIcon(): Electron.NativeImage {
  const size = 16;
  const buf = Buffer.alloc(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    buf[i * 4] = 70;      // R
    buf[i * 4 + 1] = 130; // G
    buf[i * 4 + 2] = 180; // B
    buf[i * 4 + 3] = 255; // A
  }
  return nativeImage.createFromBitmap(buf, { width: size, height: size, scaleFactor: 1.0 });
}

function createTray(onMutate: () => void): void {
  const icon = makeTrayIcon();
  tray = new Tray(icon);
  const menu = Menu.buildFromTemplate([
    { label: "顯示主視窗", click: () => focusMainWindow() },
    {
      label: "快速新增任務",
      click: () => {
        if (readOnlyMode) {
          new Notification({ title: "桌面提醒", body: "唯讀模式：無法儲存變更" }).show();
          return;
        }
        const task = store.createTask({ title: "新任務" });
        publishTasks();
        onMutate();
        new Notification({ title: "桌面提醒", body: `已新增：${task.title}` }).show();
      }
    },
    { type: "separator" },
    { label: "結束", role: "quit" }
  ]);

  tray.setToolTip("桌面提醒");
  tray.setContextMenu(menu);
  tray.on("click", () => focusMainWindow());
}

app.whenReady().then(async () => {
  app.setAppUserModelId("DeskReminder.App");

  const locked = app.requestSingleInstanceLock();
  if (!locked) {
    app.quit();
    return;
  }

  app.on("second-instance", () => {
    focusMainWindow();
  });

  app.on("render-process-gone", (_event, _wc, details) => {
    requestRelaunch("render-process-gone", `${details.reason}:${details.exitCode}`);
  });

  const data = resolveDataDir();
  readOnlyMode = data.readOnly;
  crashDirPath = path.join(data.dir, "crashes");
  watchdogLogPath = path.join(data.dir, "watchdog.log");
  app.setPath("crashDumps", crashDirPath);

  crashReporter.start({
    submitURL: "",
    uploadToServer: false,
    compress: false,
    ignoreSystemCrashHandler: false
  });

  const taskPersistence = new JsonTaskPersistence(path.join(data.dir, "tasks.json"));
  const settingsPersistence = new JsonSettingsPersistence(path.join(data.dir, "settings.json"));

  const [existingTasks, loadedSettings] = await Promise.all([taskPersistence.load(), settingsPersistence.load()]);
  settings = loadedSettings;
  store.replaceAll(existingTasks);

  scheduler = new ReminderScheduler({
    queueIntervalMs: settings.queueIntervalMs,
    escalationMinutes: settings.escalationMinutes,
    maxEscalations: settings.maxEscalations,
    missedSummaryThreshold: settings.missedSummaryThreshold,
    dndStart: settings.dndStart,
    dndEnd: settings.dndEnd
  });

  createWindow();
  createTray(() => scheduleTaskPersist(taskPersistence));
  publishTasks();
  publishSettings();

  emitMissedCatchUp(new Date(), taskPersistence);

  powerMonitor.on("resume", () => {
    writeJsonLine(e2eLogPath, { event: "power_resume", source: "os" });
    emitMissedCatchUp(new Date(), taskPersistence);
  });

  setInterval(() => {
    const now = new Date();
    const anomaly = clockDetector.check(now);
    if (anomaly) {
      writeJsonLine(path.join(data.dir, "clock-anomaly.log"), anomaly as unknown as Record<string, unknown>);
      new Notification({
        title: "桌面提醒",
        body: `系統時間異常跳動（${anomaly.direction}，${Math.round(anomaly.deltaMs / 60000)} 分鐘）`
      }).show();
      emitMissedCatchUp(now, taskPersistence);
    }

    const notes = scheduler.advance(now, store.listTasks());
    for (const note of notes) {
      if (note.taskId) {
        store.markReminderTriggered(note.taskId, note.triggerAt);
        scheduleTaskPersist(taskPersistence);
      }
      emitReminder(note, taskPersistence);
    }
  }, 1000);

  if (e2eToastMode) {
    triggerE2EToast(taskPersistence);
  }
  if (e2eSleepMode) {
    triggerE2ESleepStress(taskPersistence);
  }
  if (e2eHibernateProbeMode) {
    triggerE2EHibernateProbe(taskPersistence);
  }

  ipcMain.handle("tasks:list", () => store.listTasks());
  ipcMain.handle("tasks:create", (_event, title: string) => {
    const err = requireWritable();
    if (err) return err;

    const task = store.createTask({ title });
    publishTasks();
    scheduleTaskPersist(taskPersistence);
    return task;
  });

  ipcMain.handle("tasks:softDelete", (_event, taskId: string) => {
    const err = requireWritable();
    if (err) return err;

    store.softDelete(taskId);
    scheduler.acknowledge(taskId);
    publishTasks();
    scheduleTaskPersist(taskPersistence);
    return { ok: true };
  });

  ipcMain.handle("tasks:complete", (_event, taskId: string) => completeTask(taskId, taskPersistence));
  ipcMain.handle("tasks:snooze", (_event, taskId: string, minutes: number) => snoozeTask(taskId, minutes, taskPersistence));

  ipcMain.handle("tasks:undo", () => {
    store.undo();
    publishTasks();
    scheduleTaskPersist(taskPersistence);
    return { ok: true };
  });

  ipcMain.handle("tasks:redo", () => {
    store.redo();
    publishTasks();
    scheduleTaskPersist(taskPersistence);
    return { ok: true };
  });

  ipcMain.handle("tasks:reorder", (_event, taskId: string, direction: "up" | "down") => {
    const err = requireWritable();
    if (err) return err;

    store.reorderTask(taskId, direction);
    publishTasks();
    scheduleTaskPersist(taskPersistence);
    return { ok: true };
  });

  ipcMain.handle("tasks:update", (_event, taskId: string, patch: { title?: string; description?: string; reminderAt?: string[]; checklist?: { id: string; text: string; done: boolean }[]; status?: string; priority?: string }) => {
    const err = requireWritable();
    if (err) return err;

    store.updateTask(taskId, patch);
    publishTasks();
    scheduleTaskPersist(taskPersistence);
    return { ok: true };
  });

  ipcMain.handle("settings:get", () => settings);
  ipcMain.handle("settings:update", async (_event, patch: Partial<AppSettings>) => {
    const err = requireWritable();
    if (err) return err;

    settings = { ...settings, ...patch };
    scheduler.updateConfig({
      queueIntervalMs: settings.queueIntervalMs,
      escalationMinutes: settings.escalationMinutes,
      maxEscalations: settings.maxEscalations,
      missedSummaryThreshold: settings.missedSummaryThreshold,
      dndStart: settings.dndStart,
      dndEnd: settings.dndEnd
    });

    await settingsPersistence.save(settings);
    publishSettings();
    return settings;
  });

  ipcMain.handle("tasks:exportCsv", () => {
    return exportTasksToCsv(store.listTasks());
  });

  ipcMain.handle("tasks:importJson", (_event, content: string) => {
    const err = requireWritable();
    if (err) return err;

    const summary = importTasksFromJson(content);
    for (const t of summary.tasks) {
      const created = store.createTask({ title: t.title, dueAt: t.dueAt ?? null });
      store.updateTask(created.id, {
        status: t.status,
        priority: t.priority,
        reminderAt: t.reminderAt,
        checklist: t.checklist
      });
    }
    if (summary.tasks.length > 0) {
      publishTasks();
      scheduleTaskPersist(taskPersistence);
    }
    return { imported: summary.successCount, failed: summary.failedCount, errors: summary.errors };
  });

  ipcMain.handle("watchdog:getStatus", () => {
    return {
      events: readWatchdogEvents(watchdogLogPath, 300),
      dumps: listCrashDumps(crashDirPath)
    };
  });
});

app.on("window-all-closed", () => {
  // Keep app resident in system tray on Windows.
});
