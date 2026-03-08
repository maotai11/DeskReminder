import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("deskReminder", {
  listTasks: () => ipcRenderer.invoke("tasks:list"),
  createTask: (title: string) => ipcRenderer.invoke("tasks:create", title),
  softDelete: (taskId: string) => ipcRenderer.invoke("tasks:softDelete", taskId),
  completeTask: (taskId: string) => ipcRenderer.invoke("tasks:complete", taskId),
  snoozeTask: (taskId: string, minutes: number) => ipcRenderer.invoke("tasks:snooze", taskId, minutes),
  updateTask: (taskId: string, patch: unknown) => ipcRenderer.invoke("tasks:update", taskId, patch),
  reorderTask: (taskId: string, direction: string) => ipcRenderer.invoke("tasks:reorder", taskId, direction),
  undo: () => ipcRenderer.invoke("tasks:undo"),
  redo: () => ipcRenderer.invoke("tasks:redo"),
  getSettings: () => ipcRenderer.invoke("settings:get"),
  updateSettings: (patch: unknown) => ipcRenderer.invoke("settings:update", patch),
  exportCsv: () => ipcRenderer.invoke("tasks:exportCsv"),
  importJson: (content: string) => ipcRenderer.invoke("tasks:importJson", content),
  getWatchdogStatus: () => ipcRenderer.invoke("watchdog:getStatus"),
  onTasksChanged: (handler: (tasks: unknown[]) => void) => {
    ipcRenderer.on("tasks:changed", (_event, tasks) => handler(tasks));
  },
  onReminderFired: (handler: (item: unknown) => void) => {
    ipcRenderer.on("reminder:fired", (_event, item) => handler(item));
  },
  onSettingsChanged: (handler: (settings: unknown) => void) => {
    ipcRenderer.on("settings:changed", (_event, settings) => handler(settings));
  }
});
