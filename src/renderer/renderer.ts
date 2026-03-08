export {};

type ChecklistItem = { id: string; text: string; done: boolean };

type Task = {
  id: string;
  title: string;
  description: string;
  status: string;
  priority: string;
  dueAt: string | null;
  reminderAt: string[];
  checklist: ChecklistItem[];
};

type ReminderNotice = {
  kind: "task" | "summary";
  reason: "due" | "missed" | "escalation";
  taskId?: string;
  title: string;
  triggerAt: string;
  count?: number;
};

type AppSettings = {
  dndStart: string;
  dndEnd: string;
  queueIntervalMs: number;
  escalationMinutes: number;
  maxEscalations: number;
  missedSummaryThreshold: number;
};

type WatchdogStatus = {
  events: Array<Record<string, unknown>>;
  dumps: string[];
};

const taskList = document.getElementById("taskList") as HTMLUListElement;
const quickTitle = document.getElementById("quickTitle") as HTMLInputElement;
const addTaskBtn = document.getElementById("addTask") as HTMLButtonElement;
const undoBtn = document.getElementById("undo") as HTMLButtonElement;
const redoBtn = document.getElementById("redo") as HTMLButtonElement;
const reminderFeed = document.getElementById("reminderFeed") as HTMLUListElement;

const sDndStart = document.getElementById("sDndStart") as HTMLInputElement;
const sDndEnd = document.getElementById("sDndEnd") as HTMLInputElement;
const sQueue = document.getElementById("sQueue") as HTMLInputElement;
const sEscMinutes = document.getElementById("sEscMinutes") as HTMLInputElement;
const sEscMax = document.getElementById("sEscMax") as HTMLInputElement;
const sMissed = document.getElementById("sMissed") as HTMLInputElement;
const saveSettingsBtn = document.getElementById("saveSettings") as HTMLButtonElement;
const settingsMsg = document.getElementById("settingsMsg") as HTMLDivElement;

const refreshWatchdogBtn = document.getElementById("refreshWatchdog") as HTMLButtonElement;
const watchdogSummary = document.getElementById("watchdogSummary") as HTMLDivElement;
const watchdogEvents = document.getElementById("watchdogEvents") as HTMLUListElement;

const exportCsvBtn = document.getElementById("exportCsvBtn") as HTMLButtonElement;
const importJsonBtn = document.getElementById("importJsonBtn") as HTMLButtonElement;
const importJsonInput = document.getElementById("importJsonInput") as HTMLInputElement;
const importMsg = document.getElementById("importMsg") as HTMLDivElement;

const detailSaveBtn = document.getElementById("detailSave") as HTMLButtonElement;
const detailReminderAt = document.getElementById("detailReminderAt") as HTMLInputElement;
const detailMsg = document.getElementById("detailMsg") as HTMLDivElement;
const detailChecklist = document.getElementById("detailChecklist") as HTMLDivElement;
const checklistAddBtn = document.getElementById("checklistAdd") as HTMLButtonElement;
const checklistNewText = document.getElementById("checklistNewText") as HTMLInputElement;

let selectedTaskId: string | null = null;
let tasks: Task[] = [];
let activeFilter = "all";

function renderSettings(s: AppSettings): void {
  sDndStart.value = s.dndStart;
  sDndEnd.value = s.dndEnd;
  sQueue.value = String(s.queueIntervalMs);
  sEscMinutes.value = String(s.escalationMinutes);
  sEscMax.value = String(s.maxEscalations);
  sMissed.value = String(s.missedSummaryThreshold);
}

async function loadSettings(): Promise<void> {
  const settings = await window.deskReminder.getSettings();
  renderSettings(settings);
}

async function refreshWatchdog(): Promise<void> {
  const status = (await window.deskReminder.getWatchdogStatus()) as WatchdogStatus;
  watchdogSummary.textContent = `事件 ${status.events.length} 筆 / dump ${status.dumps.length} 筆`;
  watchdogEvents.innerHTML = "";

  for (const ev of status.events.slice(-20).reverse()) {
    const li = document.createElement("li");
    const ts = String(ev.ts ?? "");
    const event = String(ev.event ?? "");
    const reason = String(ev.reason ?? "");
    li.textContent = `${ts} ${event} ${reason}`.trim();
    watchdogEvents.appendChild(li);
  }
}

const REASON_LABEL: Record<string, string> = {
  due: "到期",
  missed: "漏接",
  escalation: "升級提醒"
};

function appendReminder(item: ReminderNotice): void {
  const li = document.createElement("li");
  const t = new Date(item.triggerAt).toLocaleString();
  li.textContent = `[${REASON_LABEL[item.reason] ?? item.reason}] ${item.title} (${t})`;
  reminderFeed.prepend(li);

  while (reminderFeed.children.length > 30) {
    reminderFeed.removeChild(reminderFeed.lastChild as Node);
  }
}

function renderChecklist(task: Task): void {
  detailChecklist.innerHTML = "";
  const items = task.checklist ?? [];
  for (const item of items) {
    const row = document.createElement("div");
    row.className = "checklist-item";

    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.checked = item.done;
    cb.onchange = async () => {
      const current = tasks.find((t) => t.id === task.id);
      if (!current) return;
      const updated = current.checklist.map((i) => i.id === item.id ? { ...i, done: cb.checked } : i);
      await window.deskReminder.updateTask(task.id, { checklist: updated });
    };

    const span = document.createElement("span");
    span.className = "cl-text" + (item.done ? " done" : "");
    span.textContent = item.text;

    const del = document.createElement("button");
    del.className = "checklist-del";
    del.textContent = "✕";
    del.onclick = async () => {
      const current = tasks.find((t) => t.id === task.id);
      if (!current) return;
      const updated = current.checklist.filter((i) => i.id !== item.id);
      await window.deskReminder.updateTask(task.id, { checklist: updated });
    };

    row.appendChild(cb);
    row.appendChild(span);
    row.appendChild(del);
    detailChecklist.appendChild(row);
  }
}

const STATUS_LABEL: Record<string, string> = {
  active: "待辦",
  completed: "完成",
  deleted: "已刪除",
  snoozed: "已延後",
  archived: "已封存",
  overdue: "逾期",
  paused: "已暫停"
};

function localDateStr(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function latestFutureReminder(reminderAt: string[]): string | null {
  const nowIso = new Date().toISOString();
  const future = reminderAt.filter((r) => r >= nowIso);
  if (future.length > 0) return future[future.length - 1];
  return reminderAt.length > 0 ? reminderAt[reminderAt.length - 1] : null;
}

function fillReminderInput(reminderAt: string[]): void {
  const r = latestFutureReminder(reminderAt);
  if (r) {
    const d = new Date(r);
    const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
    detailReminderAt.value = local.toISOString().slice(0, 16);
  } else {
    detailReminderAt.value = "";
  }
}

function render(): void {
  taskList.innerHTML = "";
  const now = new Date();
  const todayStr = localDateStr(now.toISOString());
  const nowIso = now.toISOString();
  const filtered = tasks.filter((task) => {
    if (activeFilter === "deleted") return task.status === "deleted";
    if (task.status === "deleted") return false;
    if (activeFilter === "all") return true;
    if (activeFilter === "today") return task.reminderAt.some((r) => localDateStr(r) === todayStr);
    if (activeFilter === "overdue") return task.reminderAt.some((r) => r < nowIso) && task.status !== "completed";
    if (activeFilter === "important") return task.reminderAt.length > 0 && task.status === "active";
    return true;
  });
  for (const task of filtered) {
    const li = document.createElement("li");
    li.className = task.status === "deleted" ? "deleted" : "";

    const title = document.createElement("button");
    title.textContent = `${task.title} (${STATUS_LABEL[task.status] ?? task.status})`;
    title.onclick = () => {
      selectedTaskId = task.id;
      detailMsg.textContent = "";
      const input = document.getElementById("detailTitle") as HTMLInputElement;
      const desc = document.getElementById("detailDescription") as HTMLTextAreaElement;
      const empty = document.getElementById("detailEmpty") as HTMLDivElement;
      const detail = document.getElementById("detail") as HTMLDivElement;
      input.value = task.title;
      desc.value = task.description ?? "";
      fillReminderInput(task.reminderAt);
      empty.classList.add("hidden");
      detail.classList.remove("hidden");
      renderChecklist(task);
    };

    const actions = document.createElement("div");
    actions.className = "actions";

    const up = document.createElement("button");
    up.className = "order-btn";
    up.textContent = "↑";
    up.onclick = async () => { await window.deskReminder.reorderTask(task.id, "up"); };

    const down = document.createElement("button");
    down.className = "order-btn";
    down.textContent = "↓";
    down.onclick = async () => { await window.deskReminder.reorderTask(task.id, "down"); };

    const done = document.createElement("button");
    done.textContent = "完成";
    done.onclick = async () => {
      const result = await window.deskReminder.completeTask(task.id);
      if (result?.error) alert(result.error);
    };

    const snooze = document.createElement("button");
    snooze.textContent = "延後10分";
    snooze.onclick = async () => {
      const result = await window.deskReminder.snoozeTask(task.id, 10);
      if (result?.error) alert(result.error);
    };

    const del = document.createElement("button");
    del.className = "delete";
    del.textContent = "刪除";
    del.onclick = async () => {
      const result = await window.deskReminder.softDelete(task.id);
      if (result?.error) alert(result.error);
    };

    actions.appendChild(up);
    actions.appendChild(down);
    actions.appendChild(done);
    actions.appendChild(snooze);
    actions.appendChild(del);
    li.appendChild(title);
    li.appendChild(actions);
    taskList.appendChild(li);
  }
}

async function refresh(): Promise<void> {
  tasks = await window.deskReminder.listTasks();
  render();
}

document.querySelectorAll<HTMLButtonElement>("[data-filter]").forEach((btn) => {
  btn.onclick = () => {
    activeFilter = btn.dataset.filter ?? "all";
    document.querySelectorAll<HTMLButtonElement>("[data-filter]").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    render();
  };
});

detailSaveBtn.onclick = async () => {
  if (!selectedTaskId) return;
  const titleInput = document.getElementById("detailTitle") as HTMLInputElement;
  const descInput = document.getElementById("detailDescription") as HTMLTextAreaElement;
  if (!titleInput.value.trim()) { detailMsg.textContent = "標題不可為空"; return; }
  const existing = tasks.find((t) => t.id === selectedTaskId)?.reminderAt ?? [];
  const nowIso = new Date().toISOString();
  const otherReminders = existing.filter((r) => r !== latestFutureReminder(existing) && r >= nowIso);
  const reminderIso = detailReminderAt.value
    ? [new Date(detailReminderAt.value).toISOString(), ...otherReminders]
    : [];
  const result = await window.deskReminder.updateTask(selectedTaskId, {
    title: titleInput.value,
    description: descInput.value,
    reminderAt: reminderIso
  });
  if (result?.error) {
    alert(result.error);
  } else {
    detailMsg.textContent = `已儲存：${new Date().toLocaleTimeString()}`;
  }
};

addTaskBtn.onclick = async () => {
  const title = quickTitle.value.trim();
  if (!title) return;
  const result = await window.deskReminder.createTask(title);
  if (result?.error) {
    alert(result.error);
    return;
  }
  quickTitle.value = "";
};

quickTitle.addEventListener("keydown", async (e) => {
  if (e.key === "Enter") {
    addTaskBtn.click();
  }
});

undoBtn.onclick = async () => { await window.deskReminder.undo(); };
redoBtn.onclick = async () => { await window.deskReminder.redo(); };

saveSettingsBtn.onclick = async () => {
  const patch: Partial<AppSettings> = {
    dndStart: sDndStart.value,
    dndEnd: sDndEnd.value,
    queueIntervalMs: Number(sQueue.value),
    escalationMinutes: Number(sEscMinutes.value),
    maxEscalations: Number(sEscMax.value),
    missedSummaryThreshold: Number(sMissed.value)
  };

  try {
    const result = await window.deskReminder.updateSettings(patch);
    if ((result as { error?: string }).error) {
      settingsMsg.textContent = (result as { error: string }).error;
      return;
    }
    settingsMsg.textContent = `已儲存：${new Date().toLocaleTimeString()}`;
    renderSettings(result as AppSettings);
  } catch (e) {
    settingsMsg.textContent = `儲存失敗：${String(e).slice(0, 80)}`;
  }
};

refreshWatchdogBtn.onclick = async () => {
  await refreshWatchdog();
};

window.deskReminder.onTasksChanged((nextTasks: Task[]) => {
  tasks = nextTasks;
  if (selectedTaskId) {
    const updated = tasks.find((t) => t.id === selectedTaskId);
    if (!updated) {
      selectedTaskId = null;
      document.getElementById("detail")!.classList.add("hidden");
      document.getElementById("detailEmpty")!.classList.remove("hidden");
    } else {
      const titleInput = document.getElementById("detailTitle") as HTMLInputElement;
      const descInput = document.getElementById("detailDescription") as HTMLTextAreaElement;
      titleInput.value = updated.title;
      descInput.value = updated.description ?? "";
      fillReminderInput(updated.reminderAt);
      renderChecklist(updated);
    }
  }
  render();
});

window.deskReminder.onReminderFired((item: ReminderNotice) => {
  appendReminder(item);
});

window.deskReminder.onSettingsChanged((s: AppSettings) => {
  renderSettings(s);
});

checklistAddBtn.onclick = async () => {
  if (!selectedTaskId) return;
  const text = checklistNewText.value.trim();
  if (!text) return;
  const task = tasks.find((t) => t.id === selectedTaskId);
  if (!task) return;
  const newItem: ChecklistItem = { id: `cl-${Date.now()}`, text, done: false };
  const updated = [...(task.checklist ?? []), newItem];
  const result = await window.deskReminder.updateTask(selectedTaskId, { checklist: updated });
  if (result?.error) { alert(result.error); return; }
  checklistNewText.value = "";
};

checklistNewText.addEventListener("keydown", (e) => {
  if (e.key === "Enter") checklistAddBtn.click();
});

exportCsvBtn.onclick = async () => {
  const csv = await window.deskReminder.exportCsv();
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `deskreminder-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
};

importJsonBtn.onclick = () => { importJsonInput.click(); };

importJsonInput.onchange = async () => {
  const file = importJsonInput.files?.[0];
  if (!file) return;
  const text = await file.text();
  const result = await window.deskReminder.importJson(text);
  if ((result as { error?: string }).error) {
    importMsg.textContent = `匯入失敗：${(result as { error: string }).error}`;
  } else {
    const r = result as { imported: number; failed: number; errors: string[] };
    const errText = r.errors?.length ? `（${r.errors.slice(0, 3).join("；")}）` : "";
    importMsg.textContent = `已匯入 ${r.imported} 筆，失敗 ${r.failed} 筆${errText}`;
  }
  importJsonInput.value = "";
};

refresh();
loadSettings();
refreshWatchdog();
