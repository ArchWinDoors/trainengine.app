import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { config } from "../config.js";
import { withRlsTx } from "../db/pool.js";
import {
  decryptSecret,
  encryptSecret,
  signStatePayload,
  verifyStatePayload,
} from "../lib/crypto.js";
import {
  fetchHabitsForClient,
  fetchMealsForClient,
  fetchWorkoutsForClient,
  resolveExternalClient,
  type ResolvedApiPrincipal,
} from "./externalApi.js";

const TIDE_GOOGLE_SCOPES = [
  "https://www.googleapis.com/auth/userinfo.email",
  "https://www.googleapis.com/auth/calendar",
  "https://www.googleapis.com/auth/gmail.modify",
  "https://www.googleapis.com/auth/tasks.readonly",
  "https://www.googleapis.com/auth/drive.file",
  "https://www.googleapis.com/auth/contacts.readonly",
  "https://www.googleapis.com/auth/contacts.other.readonly",
].join(" ");

interface TideSnapshotDoc {
  schemaVersion: number;
  updatedAt: string;
  deviceId: string;
  profile: {
    name: string;
    timezone: string;
    workStartHour: number;
    workEndHour: number;
    weekStartsOn: 0 | 1;
  };
  calendars: Array<Record<string, unknown>>;
  projects: Array<{ id: string; name: string; color: string; archived: boolean }>;
  tasks: Array<{
    id: string;
    title: string;
    notes?: string;
    date: string | null;
    backlog: boolean;
    completed: boolean;
    priority: string;
    estimateMinutes: number;
    actualMinutes: number;
    projectId: string | null;
    calendarId: string;
    subtasks: Array<{ id: string; title: string; completed: boolean; position: number }>;
    position: number;
    source: string;
    createdAt: string;
    updatedAt: string;
  }>;
  timeBlocks: Array<{
    id: string;
    title: string;
    date: string;
    startMinutes: number;
    durationMinutes: number;
    taskId: string | null;
    calendarId: string;
  }>;
  events: Array<{
    id: string;
    title: string;
    date: string;
    startMinutes: number;
    durationMinutes: number;
    allDay?: boolean;
    location?: string;
    notes?: string;
    calendarId: string;
    source: string;
  }>;
  reminders: Array<{
    id: string;
    title: string;
    dueDate?: string;
    dueTime?: string;
    completed: boolean;
    priority: string;
    source: string;
  }>;
  mail: Array<Record<string, unknown>>;
  ideaBoards: Array<{
    id: string;
    title: string;
    description?: string;
    columns: Array<{ id: string; boardId: string; title: string; position: number }>;
    cards: Array<{
      id: string;
      columnId: string;
      title: string;
      notes?: string;
      position: number;
      checklist: Array<{ id: string; title: string; completed: boolean }>;
    }>;
  }>;
  trainEngine: {
    habits: Array<Record<string, unknown>>;
    meals: Array<Record<string, unknown>>;
    workouts: Array<Record<string, unknown>>;
    lastSyncedAt?: string;
  };
  settings?: Record<string, unknown>;
}

function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function toIsoDate(d: Date): string {
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}

function createEmptyTideSnapshot(): TideSnapshotDoc {
  return {
    schemaVersion: 1,
    updatedAt: new Date().toISOString(),
    deviceId: "trainengine-backend",
    profile: {
      name: "Family Planner",
      timezone: "Australia/Brisbane",
      workStartHour: 9,
      workEndHour: 18,
      weekStartsOn: 1,
    },
    calendars: [
      { id: "cal-family", name: "Family Main Calendar", color: "#882B00", visible: true, source: "local" },
      { id: "cal-work", name: "Work & Deep Focus", color: "#186966", visible: true, source: "local" },
      { id: "cal-home", name: "Home & Kids", color: "#004E7D", visible: true, source: "local" },
      { id: "cal-trainengine", name: "TrainEngine Fitness", color: "#2E8A78", visible: true, source: "trainengine" },
    ],
    projects: [
      { id: "proj-family", name: "Family & Home", color: "#186966", archived: false },
      { id: "proj-work", name: "Deep Work", color: "#882B00", archived: false },
    ],
    tasks: [],
    timeBlocks: [],
    events: [],
    reminders: [],
    mail: [],
    ideaBoards: [],
    trainEngine: { habits: [], meals: [], workouts: [] },
  };
}

function getCallbackUrl(req: FastifyRequest): string {
  if (config.TIDE_OAUTH_CALLBACK_URL) return config.TIDE_OAUTH_CALLBACK_URL;
  const fwdProto = (req.headers["x-forwarded-proto"] as string | undefined)?.split(",")[0]?.trim();
  const proto = fwdProto === "http" ? "http" : "https";
  const host =
    (req.headers["x-forwarded-host"] as string | undefined)?.split(",")[0]?.trim() ||
    req.headers.host ||
    config.PLATFORM_DOMAIN;
  return `${proto}://${host}/api/tide/google/callback`;
}

function isAllowedReturnUrl(raw: string | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (trimmed.startsWith("tidecalendar://")) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (
      parsed.protocol === "https:" ||
      (parsed.protocol === "http:" && (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1"))
    ) {
      return trimmed;
    }
  } catch {
    return null;
  }
  return null;
}

async function loadSnapshot(principal: ResolvedApiPrincipal): Promise<TideSnapshotDoc> {
  return withRlsTx({ role: "client", trainerId: principal.trainerId, userId: principal.clientId }, async (db) => {
    const res = await db.query<{ payload: TideSnapshotDoc }>(
      `SELECT payload FROM tide_calendar_snapshots WHERE client_id = $1 LIMIT 1`,
      [principal.clientId]
    );
    const existing = res.rows[0]?.payload;
    if (existing && Array.isArray(existing.tasks)) return existing;
    return createEmptyTideSnapshot();
  });
}

async function saveSnapshot(principal: ResolvedApiPrincipal, next: TideSnapshotDoc): Promise<TideSnapshotDoc> {
  const stamped: TideSnapshotDoc = {
    ...next,
    schemaVersion: 1,
    updatedAt: new Date().toISOString(),
  };
  await withRlsTx({ role: "client", trainerId: principal.trainerId, userId: principal.clientId }, async (db) => {
    await db.query(
      `INSERT INTO tide_calendar_snapshots (client_id, trainer_id, payload, updated_at)
       VALUES ($1, $2, $3::jsonb, now())
       ON CONFLICT (client_id) DO UPDATE
       SET payload = EXCLUDED.payload, updated_at = now()`,
      [principal.clientId, principal.trainerId, JSON.stringify(stamped)]
    );
  });
  return stamped;
}

async function mutateSnapshot(
  principal: ResolvedApiPrincipal,
  fn: (s: TideSnapshotDoc) => void
): Promise<TideSnapshotDoc> {
  const current = await loadSnapshot(principal);
  fn(current);
  return saveSnapshot(principal, current);
}

// =========================================================================
// 51-TOOL MCP DEFINITIONS & DISPATCHER (Streamable HTTP JSON-RPC 2.0)
// =========================================================================
interface McpToolDef {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

const objSchema = (properties: Record<string, unknown>, required?: string[]) => ({
  type: "object",
  properties,
  ...(required && required.length > 0 ? { required } : {}),
});

const MCP_TOOLS: McpToolDef[] = [
  // Tasks (9)
  { name: "list_tasks", description: "List tasks with optional filters (date, backlog, completed, projectId)", inputSchema: objSchema({ date: { type: "string" }, backlog: { type: "boolean" }, completed: { type: "boolean" }, projectId: { type: "string" } }) },
  { name: "get_task", description: "Get detailed information about a task by ID", inputSchema: objSchema({ id: { type: "string" } }, ["id"]) },
  { name: "create_task", description: "Create a new task", inputSchema: objSchema({ title: { type: "string" }, notes: { type: "string" }, date: { type: ["string", "null"] }, priority: { type: "string" }, estimateMinutes: { type: "number" }, projectId: { type: ["string", "null"] }, calendarId: { type: "string" } }, ["title"]) },
  { name: "update_task", description: "Update fields on an existing task", inputSchema: objSchema({ id: { type: "string" }, title: { type: "string" }, notes: { type: "string" }, priority: { type: "string" }, estimateMinutes: { type: "number" }, projectId: { type: ["string", "null"] } }, ["id"]) },
  { name: "complete_task", description: "Mark a task as completed", inputSchema: objSchema({ id: { type: "string" } }, ["id"]) },
  { name: "uncomplete_task", description: "Reopen a completed task", inputSchema: objSchema({ id: { type: "string" } }, ["id"]) },
  { name: "delete_task", description: "Permanently delete a task", inputSchema: objSchema({ id: { type: "string" } }, ["id"]) },
  { name: "schedule_task", description: "Move a task to a YYYY-MM-DD date or null for backlog", inputSchema: objSchema({ id: { type: "string" }, date: { type: ["string", "null"] } }, ["id", "date"]) },
  { name: "reorder_tasks", description: "Reorder tasks by ordered ID list", inputSchema: objSchema({ orderedIds: { type: "array", items: { type: "string" } } }, ["orderedIds"]) },
  // Subtasks (5)
  { name: "list_subtasks", description: "List subtasks for a task", inputSchema: objSchema({ taskId: { type: "string" } }, ["taskId"]) },
  { name: "create_subtask", description: "Add a subtask to a task", inputSchema: objSchema({ taskId: { type: "string" }, title: { type: "string" } }, ["taskId", "title"]) },
  { name: "toggle_subtask", description: "Toggle completion on a subtask", inputSchema: objSchema({ taskId: { type: "string" }, subtaskId: { type: "string" } }, ["taskId", "subtaskId"]) },
  { name: "update_subtask", description: "Update a subtask title or position", inputSchema: objSchema({ taskId: { type: "string" }, subtaskId: { type: "string" }, title: { type: "string" }, position: { type: "number" } }, ["taskId", "subtaskId"]) },
  { name: "delete_subtask", description: "Delete a subtask", inputSchema: objSchema({ taskId: { type: "string" }, subtaskId: { type: "string" } }, ["taskId", "subtaskId"]) },
  // Projects (4)
  { name: "list_projects", description: "List projects with open and backlog counts", inputSchema: objSchema({}) },
  { name: "create_project", description: "Create a project", inputSchema: objSchema({ name: { type: "string" }, color: { type: "string" } }, ["name"]) },
  { name: "update_project", description: "Update project name, color, or archive state", inputSchema: objSchema({ id: { type: "string" }, name: { type: "string" }, color: { type: "string" }, archived: { type: "boolean" } }, ["id"]) },
  { name: "delete_project", description: "Delete a project", inputSchema: objSchema({ id: { type: "string" } }, ["id"]) },
  // Time Blocks (7)
  { name: "list_time_blocks", description: "List time blocks optionally filtered by date", inputSchema: objSchema({ date: { type: "string" } }) },
  { name: "get_time_block", description: "Get a time block by ID", inputSchema: objSchema({ id: { type: "string" } }, ["id"]) },
  { name: "create_time_block", description: "Schedule a new time block", inputSchema: objSchema({ title: { type: "string" }, date: { type: "string" }, startMinutes: { type: "number" }, durationMinutes: { type: "number" }, taskId: { type: ["string", "null"] }, calendarId: { type: "string" } }, ["title", "date", "startMinutes"]) },
  { name: "update_time_block", description: "Update time block details", inputSchema: objSchema({ id: { type: "string" }, title: { type: "string" }, date: { type: "string" }, startMinutes: { type: "number" }, durationMinutes: { type: "number" } }, ["id"]) },
  { name: "delete_time_block", description: "Remove a time block", inputSchema: objSchema({ id: { type: "string" } }, ["id"]) },
  { name: "link_task_to_time_block", description: "Link or unlink a task to a time block", inputSchema: objSchema({ timeBlockId: { type: "string" }, taskId: { type: ["string", "null"] } }, ["timeBlockId", "taskId"]) },
  { name: "get_schedule_for_day", description: "Get all events, time blocks, tasks, workouts, and meals for a YYYY-MM-DD date", inputSchema: objSchema({ date: { type: "string" } }, ["date"]) },
  // Calendar Events & Week Tides (6)
  { name: "list_calendar_events", description: "List calendar events for a date range", inputSchema: objSchema({ startDate: { type: "string" }, endDate: { type: "string" } }) },
  { name: "create_calendar_event", description: "Create a calendar event", inputSchema: objSchema({ title: { type: "string" }, date: { type: "string" }, startMinutes: { type: "number" }, durationMinutes: { type: "number" }, location: { type: "string" }, notes: { type: "string" }, calendarId: { type: "string" } }, ["title", "date", "startMinutes"]) },
  { name: "update_calendar_event", description: "Update a calendar event", inputSchema: objSchema({ id: { type: "string" }, title: { type: "string" }, date: { type: "string" }, startMinutes: { type: "number" }, durationMinutes: { type: "number" }, location: { type: "string" } }, ["id"]) },
  { name: "delete_calendar_event", description: "Delete a calendar event", inputSchema: objSchema({ id: { type: "string" } }, ["id"]) },
  { name: "list_calendars", description: "List configured calendars", inputSchema: objSchema({}) },
  { name: "get_week_tides", description: "Compute Week Tides booked/open hours and daily tide distribution starting from weekStart (YYYY-MM-DD)", inputSchema: objSchema({ weekStart: { type: "string" } }, ["weekStart"]) },
  // Ideas Boards (10)
  { name: "list_idea_boards", description: "List all idea boards", inputSchema: objSchema({}) },
  { name: "create_idea_board", description: "Create an idea board", inputSchema: objSchema({ title: { type: "string" }, description: { type: "string" } }, ["title"]) },
  { name: "delete_idea_board", description: "Delete an idea board", inputSchema: objSchema({ id: { type: "string" } }, ["id"]) },
  { name: "create_idea_column", description: "Add a column to an idea board", inputSchema: objSchema({ boardId: { type: "string" }, title: { type: "string" } }, ["boardId", "title"]) },
  { name: "delete_idea_column", description: "Delete a column from an idea board", inputSchema: objSchema({ boardId: { type: "string" }, columnId: { type: "string" } }, ["boardId", "columnId"]) },
  { name: "list_idea_cards", description: "List cards on an idea board", inputSchema: objSchema({ boardId: { type: "string" }, columnId: { type: "string" } }, ["boardId"]) },
  { name: "create_idea_card", description: "Create a card inside an idea board column", inputSchema: objSchema({ boardId: { type: "string" }, columnId: { type: "string" }, title: { type: "string" }, notes: { type: "string" } }, ["boardId", "columnId", "title"]) },
  { name: "update_idea_card", description: "Update an idea card", inputSchema: objSchema({ boardId: { type: "string" }, cardId: { type: "string" }, title: { type: "string" }, notes: { type: "string" }, columnId: { type: "string" } }, ["boardId", "cardId"]) },
  { name: "delete_idea_card", description: "Delete an idea card", inputSchema: objSchema({ boardId: { type: "string" }, cardId: { type: "string" } }, ["boardId", "cardId"]) },
  { name: "promote_idea_to_task", description: "Promote an idea card into a task", inputSchema: objSchema({ boardId: { type: "string" }, cardId: { type: "string" }, date: { type: ["string", "null"] } }, ["boardId", "cardId"]) },
  // Reminders & Mail (4)
  { name: "list_reminders", description: "List reminders and Google Tasks", inputSchema: objSchema({}) },
  { name: "create_reminder", description: "Create a reminder", inputSchema: objSchema({ title: { type: "string" }, dueDate: { type: "string" }, dueTime: { type: "string" } }, ["title"]) },
  { name: "toggle_reminder", description: "Toggle reminder completion", inputSchema: objSchema({ id: { type: "string" } }, ["id"]) },
  { name: "list_mail_items", description: "List synced Gmail triage messages", inputSchema: objSchema({}) },
  // Live TrainEngine DB Tools (4)
  { name: "get_trainengine_summary", description: "Get live TrainEngine habits, meals, nutrition targets, and workouts from PostgreSQL", inputSchema: objSchema({ days: { type: "number" } }) },
  { name: "log_habit_completion", description: "Mark a TrainEngine habit completed on a YYYY-MM-DD date", inputSchema: objSchema({ habitId: { type: "string" }, date: { type: "string" } }, ["habitId", "date"]) },
  { name: "log_meal", description: "Log a meal into TrainEngine nutrition logs", inputSchema: objSchema({ date: { type: "string" }, mealType: { type: "string" }, title: { type: "string" }, calories: { type: "number" }, proteinGrams: { type: "number" } }, ["date", "mealType", "title"]) },
  { name: "log_workout", description: "Log a workout/activity into TrainEngine", inputSchema: objSchema({ date: { type: "string" }, title: { type: "string" }, category: { type: "string" }, durationMinutes: { type: "number" }, intensity: { type: "string" } }, ["date", "title"]) },
  // Profile (2)
  { name: "get_user_profile", description: "Get family planner profile, timezone, and working hours", inputSchema: objSchema({}) },
  { name: "update_user_profile", description: "Update planner profile name, timezone, or working hours", inputSchema: objSchema({ name: { type: "string" }, timezone: { type: "string" }, workStartHour: { type: "number" }, workEndHour: { type: "number" } }) },
];

async function executeMcpTool(
  principal: ResolvedApiPrincipal,
  name: string,
  args: Record<string, unknown>
): Promise<unknown> {
  const str = (k: string, fallback = "") => (typeof args[k] === "string" ? (args[k] as string) : fallback);
  const num = (k: string, fallback = 0) => (typeof args[k] === "number" ? (args[k] as number) : fallback);

  switch (name) {
    case "list_tasks": {
      const s = await loadSnapshot(principal);
      const tasks = s.tasks.filter((t) => {
        if (args.date !== undefined && t.date !== args.date) return false;
        if (args.backlog !== undefined && t.backlog !== args.backlog) return false;
        if (args.completed !== undefined && t.completed !== args.completed) return false;
        if (args.projectId !== undefined && t.projectId !== args.projectId) return false;
        return true;
      });
      return { count: tasks.length, tasks };
    }
    case "get_task": {
      const s = await loadSnapshot(principal);
      return s.tasks.find((t) => t.id === str("id")) ?? { error: "Task not found" };
    }
    case "create_task": {
      const now = new Date().toISOString();
      const date = typeof args.date === "string" ? args.date : null;
      const task = {
        id: uid("task"),
        title: str("title", "Untitled Task"),
        notes: str("notes"),
        date,
        backlog: !date,
        completed: false,
        priority: str("priority", "P2"),
        estimateMinutes: num("estimateMinutes", 30),
        actualMinutes: 0,
        projectId: typeof args.projectId === "string" ? args.projectId : null,
        calendarId: str("calendarId", "cal-family"),
        subtasks: [],
        position: 0,
        source: "mcp",
        createdAt: now,
        updatedAt: now,
      };
      await mutateSnapshot(principal, (s) => {
        s.tasks.unshift(task);
      });
      return task;
    }
    case "update_task": {
      let updated: unknown = { error: "Task not found" };
      await mutateSnapshot(principal, (s) => {
        const t = s.tasks.find((x) => x.id === str("id"));
        if (!t) return;
        if (args.title !== undefined) t.title = str("title");
        if (args.notes !== undefined) t.notes = str("notes");
        if (args.priority !== undefined) t.priority = str("priority");
        if (args.estimateMinutes !== undefined) t.estimateMinutes = num("estimateMinutes", t.estimateMinutes);
        if (args.projectId !== undefined) t.projectId = typeof args.projectId === "string" ? args.projectId : null;
        t.updatedAt = new Date().toISOString();
        updated = t;
      });
      return updated;
    }
    case "complete_task": {
      await mutateSnapshot(principal, (s) => {
        const t = s.tasks.find((x) => x.id === str("id"));
        if (t) {
          t.completed = true;
          t.updatedAt = new Date().toISOString();
        }
      });
      return { completed: true, id: str("id") };
    }
    case "uncomplete_task": {
      await mutateSnapshot(principal, (s) => {
        const t = s.tasks.find((x) => x.id === str("id"));
        if (t) {
          t.completed = false;
          t.updatedAt = new Date().toISOString();
        }
      });
      return { completed: false, id: str("id") };
    }
    case "delete_task": {
      await mutateSnapshot(principal, (s) => {
        s.tasks = s.tasks.filter((x) => x.id !== str("id"));
      });
      return { deleted: true, id: str("id") };
    }
    case "schedule_task": {
      const date = typeof args.date === "string" ? args.date : null;
      await mutateSnapshot(principal, (s) => {
        const t = s.tasks.find((x) => x.id === str("id"));
        if (t) {
          t.date = date;
          t.backlog = date === null;
          t.updatedAt = new Date().toISOString();
        }
      });
      return { id: str("id"), date, backlog: date === null };
    }
    case "reorder_tasks": {
      const ids = Array.isArray(args.orderedIds) ? args.orderedIds.map(String) : [];
      await mutateSnapshot(principal, (s) => {
        ids.forEach((taskId, i) => {
          const t = s.tasks.find((x) => x.id === taskId);
          if (t) t.position = i;
        });
      });
      return { reordered: ids.length };
    }
    case "list_subtasks": {
      const s = await loadSnapshot(principal);
      return s.tasks.find((t) => t.id === str("taskId"))?.subtasks ?? { error: "Task not found" };
    }
    case "create_subtask": {
      const sub = { id: uid("st"), title: str("title"), completed: false, position: Date.now() };
      await mutateSnapshot(principal, (s) => {
        s.tasks.find((t) => t.id === str("taskId"))?.subtasks.push(sub);
      });
      return sub;
    }
    case "toggle_subtask": {
      await mutateSnapshot(principal, (s) => {
        const sub = s.tasks.find((t) => t.id === str("taskId"))?.subtasks.find((x) => x.id === str("subtaskId"));
        if (sub) sub.completed = !sub.completed;
      });
      return { toggled: true, subtaskId: str("subtaskId") };
    }
    case "update_subtask": {
      await mutateSnapshot(principal, (s) => {
        const sub = s.tasks.find((t) => t.id === str("taskId"))?.subtasks.find((x) => x.id === str("subtaskId"));
        if (sub) {
          if (args.title !== undefined) sub.title = str("title");
          if (args.position !== undefined) sub.position = num("position");
        }
      });
      return { updated: true, subtaskId: str("subtaskId") };
    }
    case "delete_subtask": {
      await mutateSnapshot(principal, (s) => {
        const t = s.tasks.find((x) => x.id === str("taskId"));
        if (t) t.subtasks = t.subtasks.filter((x) => x.id !== str("subtaskId"));
      });
      return { deleted: true, subtaskId: str("subtaskId") };
    }
    case "list_projects": {
      const s = await loadSnapshot(principal);
      return s.projects.map((p) => ({
        ...p,
        openCount: s.tasks.filter((t) => t.projectId === p.id && !t.completed).length,
        backlogCount: s.tasks.filter((t) => t.projectId === p.id && t.backlog && !t.completed).length,
      }));
    }
    case "create_project": {
      const p = { id: uid("proj"), name: str("name"), color: str("color", "#186966"), archived: false };
      await mutateSnapshot(principal, (s) => {
        s.projects.push(p);
      });
      return p;
    }
    case "update_project": {
      await mutateSnapshot(principal, (s) => {
        const p = s.projects.find((x) => x.id === str("id"));
        if (!p) return;
        if (args.name !== undefined) p.name = str("name");
        if (args.color !== undefined) p.color = str("color");
        if (typeof args.archived === "boolean") p.archived = args.archived;
      });
      return { updated: true, id: str("id") };
    }
    case "delete_project": {
      await mutateSnapshot(principal, (s) => {
        s.projects = s.projects.filter((x) => x.id !== str("id"));
        s.tasks.forEach((t) => {
          if (t.projectId === str("id")) t.projectId = null;
        });
      });
      return { deleted: true, id: str("id") };
    }
    case "list_time_blocks": {
      const s = await loadSnapshot(principal);
      return args.date ? s.timeBlocks.filter((tb) => tb.date === str("date")) : s.timeBlocks;
    }
    case "get_time_block": {
      const s = await loadSnapshot(principal);
      return s.timeBlocks.find((tb) => tb.id === str("id")) ?? { error: "Not found" };
    }
    case "create_time_block": {
      const tb = {
        id: uid("tb"),
        title: str("title"),
        date: str("date"),
        startMinutes: num("startMinutes", 540),
        durationMinutes: num("durationMinutes", 60),
        taskId: typeof args.taskId === "string" ? args.taskId : null,
        calendarId: str("calendarId", "cal-family"),
      };
      await mutateSnapshot(principal, (s) => {
        s.timeBlocks.push(tb);
      });
      return tb;
    }
    case "update_time_block": {
      await mutateSnapshot(principal, (s) => {
        const tb = s.timeBlocks.find((x) => x.id === str("id"));
        if (!tb) return;
        if (args.title !== undefined) tb.title = str("title");
        if (args.date !== undefined) tb.date = str("date");
        if (args.startMinutes !== undefined) tb.startMinutes = num("startMinutes");
        if (args.durationMinutes !== undefined) tb.durationMinutes = num("durationMinutes");
      });
      return { updated: true, id: str("id") };
    }
    case "delete_time_block": {
      await mutateSnapshot(principal, (s) => {
        s.timeBlocks = s.timeBlocks.filter((x) => x.id !== str("id"));
      });
      return { deleted: true, id: str("id") };
    }
    case "link_task_to_time_block": {
      await mutateSnapshot(principal, (s) => {
        const tb = s.timeBlocks.find((x) => x.id === str("timeBlockId"));
        if (tb) tb.taskId = typeof args.taskId === "string" ? args.taskId : null;
      });
      return { timeBlockId: str("timeBlockId"), taskId: args.taskId ?? null };
    }
    case "get_schedule_for_day": {
      const date = str("date", toIsoDate(new Date()));
      const [s, workouts, mealData] = await Promise.all([
        loadSnapshot(principal),
        fetchWorkoutsForClient(principal, date, date),
        fetchMealsForClient(principal, date, date),
      ]);
      return {
        date,
        events: s.events.filter((e) => e.date === date),
        timeBlocks: s.timeBlocks.filter((tb) => tb.date === date),
        tasks: s.tasks.filter((t) => t.date === date),
        workouts,
        meals: mealData.meals,
      };
    }
    case "list_calendar_events": {
      const s = await loadSnapshot(principal);
      const start = str("startDate");
      const end = str("endDate");
      const events = s.events.filter((e) => (!start || e.date >= start) && (!end || e.date <= end));
      return { count: events.length, events };
    }
    case "create_calendar_event": {
      const ev = {
        id: uid("ev"),
        title: str("title"),
        date: str("date"),
        startMinutes: num("startMinutes", 540),
        durationMinutes: num("durationMinutes", 60),
        location: args.location ? str("location") : undefined,
        notes: args.notes ? str("notes") : undefined,
        calendarId: str("calendarId", "cal-family"),
        source: "local",
      };
      await mutateSnapshot(principal, (s) => {
        s.events.push(ev);
      });
      return ev;
    }
    case "update_calendar_event": {
      await mutateSnapshot(principal, (s) => {
        const ev = s.events.find((x) => x.id === str("id"));
        if (!ev) return;
        if (args.title !== undefined) ev.title = str("title");
        if (args.date !== undefined) ev.date = str("date");
        if (args.startMinutes !== undefined) ev.startMinutes = num("startMinutes");
        if (args.durationMinutes !== undefined) ev.durationMinutes = num("durationMinutes");
        if (args.location !== undefined) ev.location = str("location");
      });
      return { updated: true, id: str("id") };
    }
    case "delete_calendar_event": {
      await mutateSnapshot(principal, (s) => {
        s.events = s.events.filter((x) => x.id !== str("id"));
      });
      return { deleted: true, id: str("id") };
    }
    case "list_calendars": {
      const s = await loadSnapshot(principal);
      return s.calendars;
    }
    case "get_week_tides": {
      const s = await loadSnapshot(principal);
      const weekStart = str("weekStart", toIsoDate(new Date()));
      const start = new Date(`${weekStart}T00:00:00Z`);
      const dates = Array.from({ length: 7 }, (_, i) => toIsoDate(new Date(start.getTime() + i * 86_400_000)));
      const daily = dates.map((d) => {
        const mins =
          s.events.filter((e) => e.date === d && !e.allDay).reduce((acc, e) => acc + e.durationMinutes, 0) +
          s.timeBlocks.filter((b) => b.date === d).reduce((acc, b) => acc + b.durationMinutes, 0);
        return { date: d, hours: Math.round((mins / 60) * 10) / 10 };
      });
      const bookedHours = Math.round(daily.reduce((a, b) => a + b.hours, 0) * 10) / 10;
      const capacity = Math.max(1, (s.profile.workEndHour - s.profile.workStartHour) * 5);
      return {
        weekStart: dates[0],
        weekEnd: dates[6],
        bookedHours,
        openHours: Math.max(0, Math.round((capacity - bookedHours) * 10) / 10),
        daily,
      };
    }
    case "list_idea_boards":
      return (await loadSnapshot(principal)).ideaBoards;
    case "create_idea_board": {
      const board = { id: uid("board"), title: str("title"), description: str("description") || undefined, columns: [], cards: [] };
      await mutateSnapshot(principal, (s) => {
        s.ideaBoards.push(board);
      });
      return board;
    }
    case "delete_idea_board":
      await mutateSnapshot(principal, (s) => {
        s.ideaBoards = s.ideaBoards.filter((b) => b.id !== str("id"));
      });
      return { deleted: true, id: str("id") };
    case "create_idea_column": {
      const col = { id: uid("col"), boardId: str("boardId"), title: str("title"), position: Date.now() };
      await mutateSnapshot(principal, (s) => {
        s.ideaBoards.find((b) => b.id === str("boardId"))?.columns.push(col);
      });
      return col;
    }
    case "delete_idea_column":
      await mutateSnapshot(principal, (s) => {
        const b = s.ideaBoards.find((x) => x.id === str("boardId"));
        if (b) {
          b.columns = b.columns.filter((c) => c.id !== str("columnId"));
          b.cards = b.cards.filter((c) => c.columnId !== str("columnId"));
        }
      });
      return { deleted: true, columnId: str("columnId") };
    case "list_idea_cards": {
      const b = (await loadSnapshot(principal)).ideaBoards.find((x) => x.id === str("boardId"));
      if (!b) return { error: "Board not found" };
      return args.columnId ? b.cards.filter((c) => c.columnId === str("columnId")) : b.cards;
    }
    case "create_idea_card": {
      const card = { id: uid("card"), columnId: str("columnId"), title: str("title"), notes: str("notes") || undefined, position: Date.now(), checklist: [] };
      await mutateSnapshot(principal, (s) => {
        s.ideaBoards.find((b) => b.id === str("boardId"))?.cards.push(card);
      });
      return card;
    }
    case "update_idea_card":
      await mutateSnapshot(principal, (s) => {
        const card = s.ideaBoards.find((b) => b.id === str("boardId"))?.cards.find((c) => c.id === str("cardId"));
        if (!card) return;
        if (args.title !== undefined) card.title = str("title");
        if (args.notes !== undefined) card.notes = str("notes");
        if (args.columnId !== undefined) card.columnId = str("columnId");
      });
      return { updated: true, cardId: str("cardId") };
    case "delete_idea_card":
      await mutateSnapshot(principal, (s) => {
        const b = s.ideaBoards.find((x) => x.id === str("boardId"));
        if (b) b.cards = b.cards.filter((c) => c.id !== str("cardId"));
      });
      return { deleted: true, cardId: str("cardId") };
    case "promote_idea_to_task": {
      let created: unknown = { error: "Card not found" };
      await mutateSnapshot(principal, (s) => {
        const card = s.ideaBoards.find((b) => b.id === str("boardId"))?.cards.find((c) => c.id === str("cardId"));
        if (!card) return;
        const now = new Date().toISOString();
        const date = typeof args.date === "string" ? args.date : null;
        const task = {
          id: uid("task"),
          title: card.title,
          notes: card.notes ?? "",
          date,
          backlog: !date,
          completed: false,
          priority: "P2",
          estimateMinutes: 45,
          actualMinutes: 0,
          projectId: null,
          calendarId: "cal-family",
          subtasks: card.checklist.map((item, i) => ({ id: uid("st"), title: item.title, completed: item.completed, position: i })),
          position: 0,
          source: "mcp",
          createdAt: now,
          updatedAt: now,
        };
        s.tasks.unshift(task);
        created = task;
      });
      return created;
    }
    case "list_reminders":
      return (await loadSnapshot(principal)).reminders;
    case "create_reminder": {
      const rem = { id: uid("rem"), title: str("title"), dueDate: str("dueDate") || undefined, dueTime: str("dueTime") || undefined, completed: false, priority: "P2", source: "local" };
      await mutateSnapshot(principal, (s) => {
        s.reminders.unshift(rem);
      });
      return rem;
    }
    case "toggle_reminder":
      await mutateSnapshot(principal, (s) => {
        const r = s.reminders.find((x) => x.id === str("id"));
        if (r) r.completed = !r.completed;
      });
      return { toggled: true, id: str("id") };
    case "list_mail_items":
      return (await loadSnapshot(principal)).mail;
    case "get_trainengine_summary": {
      const now = new Date();
      const lookback = Math.min(60, Math.max(1, num("days", 14)));
      const from = toIsoDate(new Date(now.getTime() - lookback * 86_400_000));
      const to = toIsoDate(new Date(now.getTime() + 7 * 86_400_000));
      const [habits, mealData, workouts] = await Promise.all([
        fetchHabitsForClient(principal, from, to),
        fetchMealsForClient(principal, from, to),
        fetchWorkoutsForClient(principal, from, to),
      ]);
      return { habits, meals: mealData.meals, targets: mealData.targets, workouts, range: { from, to } };
    }
    case "log_habit_completion": {
      const habitId = str("habitId");
      const date = str("date", toIsoDate(new Date()));
      return withRlsTx({ role: "client", trainerId: principal.trainerId, userId: principal.clientId }, async (db) => {
        const h = await db.query<{ target_value: string }>(
          `SELECT target_value FROM client_habits WHERE id = $1 AND client_id = $2 LIMIT 1`,
          [habitId, principal.clientId]
        );
        if (!h.rows[0]) return { error: "Habit not found" };
        const val = Number(h.rows[0].target_value) || 1;
        await db.query(
          `INSERT INTO habit_logs (trainer_id, habit_id, client_id, logged_date, value, completed, updated_at)
           VALUES ($1, $2, $3, $4::date, $5, TRUE, now())
           ON CONFLICT (habit_id, logged_date) DO UPDATE SET value = EXCLUDED.value, completed = TRUE, updated_at = now()`,
          [principal.trainerId, habitId, principal.clientId, date, val]
        );
        return { habitId, date, completed: true };
      });
    }
    case "log_meal": {
      const date = str("date", toIsoDate(new Date()));
      const rawType = str("mealType", "lunch");
      const slot = rawType === "snack" ? "snacks" : ["breakfast", "lunch", "dinner", "snacks"].includes(rawType) ? rawType : "lunch";
      return withRlsTx({ role: "client", trainerId: principal.trainerId, userId: principal.clientId }, async (db) => {
        const res = await db.query<{ id: string }>(
          `INSERT INTO nutrition_logs (trainer_id, client_id, logged_date, meal_slot, item_name, calories, protein_g)
           VALUES ($1, $2, $3::date, $4, $5, $6, $7) RETURNING id`,
          [principal.trainerId, principal.clientId, date, slot, str("title", "Meal"), Math.round(num("calories")), num("proteinGrams")]
        );
        return { id: res.rows[0].id, date, mealType: slot === "snacks" ? "snack" : slot, title: str("title") };
      });
    }
    case "log_workout": {
      const date = str("date", toIsoDate(new Date()));
      const intensity = str("intensity", "medium");
      const dbIntensity = intensity === "low" ? "light" : intensity === "high" ? "vigorous" : "moderate";
      return withRlsTx({ role: "client", trainerId: principal.trainerId, userId: principal.clientId }, async (db) => {
        const res = await db.query<{ id: string }>(
          `INSERT INTO client_activity_logs (trainer_id, client_id, activity_type, title, duration_minutes, intensity, logged_date)
           VALUES ($1, $2, $3, $4, $5, $6, $7::date) RETURNING id`,
          [principal.trainerId, principal.clientId, str("category", "custom"), str("title", "Workout"), Math.round(num("durationMinutes", 45)), dbIntensity, date]
        );
        return { id: `activity-${res.rows[0].id}`, date, title: str("title") };
      });
    }
    case "get_user_profile":
      return (await loadSnapshot(principal)).profile;
    case "update_user_profile": {
      let profile: unknown = null;
      await mutateSnapshot(principal, (s) => {
        if (args.name !== undefined) s.profile.name = str("name");
        if (args.timezone !== undefined) s.profile.timezone = str("timezone");
        if (args.workStartHour !== undefined) s.profile.workStartHour = num("workStartHour", 9);
        if (args.workEndHour !== undefined) s.profile.workEndHour = num("workEndHour", 18);
        profile = s.profile;
      });
      return profile;
    }
    default:
      throw new Error(`Unknown MCP tool: ${name}`);
  }
}

export async function registerTideBackendRoutes(app: FastifyInstance) {
  async function requirePrincipal(req: FastifyRequest, reply: FastifyReply): Promise<ResolvedApiPrincipal | null> {
    const p = await resolveExternalClient(req);
    if (!p) {
      reply.code(401).send({ error: "Unauthorized: pass Authorization: Bearer te_api_... or X-API-Key header" });
      return null;
    }
    return p;
  }

  // =========================================================================
  // 1. HEALTH & SNAPSHOT SYNC (PostgreSQL JSONB with RLS)
  // =========================================================================
  app.get("/api/tide/health", async (_req, reply) =>
    reply.send({
      ok: true,
      service: "tide-calendar-on-trainengine",
      mcpTools: MCP_TOOLS.length,
      googleOAuthConfigured: Boolean(config.TIDE_GOOGLE_CLIENT_ID && config.TIDE_GOOGLE_CLIENT_SECRET),
      geminiConfigured: Boolean(config.GEMINI_API_KEY),
      geminiDefaultModel: config.GEMINI_TEXT_MODEL || "gemini-flash-latest",
    })
  );

  const handleGetSync = async (req: FastifyRequest, reply: FastifyReply) => {
    const principal = await requirePrincipal(req, reply);
    if (!principal) return;
    const snap = await loadSnapshot(principal);
    return reply.send(snap);
  };
  app.get("/api/tide/sync", handleGetSync);
  app.get("/api/tide/api/v1/sync", handleGetSync);

  const handlePutSync = async (req: FastifyRequest, reply: FastifyReply) => {
    const principal = await requirePrincipal(req, reply);
    if (!principal) return;
    const body = req.body as TideSnapshotDoc | null;
    if (!body || !Array.isArray(body.tasks)) {
      return reply.code(400).send({ error: "Invalid TideState payload" });
    }
    const saved = await saveSnapshot(principal, body);
    return reply.send({ ok: true, updatedAt: saved.updatedAt });
  };
  app.put("/api/tide/sync", handlePutSync);
  app.put("/api/tide/api/v1/sync", handlePutSync);

  // =========================================================================
  // 2. SERVER-SIDE GOOGLE WORKSPACE OAUTH BROKER (Multi-Account: Mac, iOS, Web)
  // =========================================================================
  app.get("/api/tide/google/status", async (req, reply) => {
    const principal = await requirePrincipal(req, reply);
    if (!principal) return;
    const rows = await withRlsTx(
      { role: "client", trainerId: principal.trainerId, userId: principal.clientId },
      async (db) => {
        const res = await db.query<{ google_email: string; expires_at: string }>(
          `SELECT google_email, expires_at
           FROM tide_google_connections
           WHERE client_id = $1
           ORDER BY updated_at DESC`,
          [principal.clientId]
        );
        return res.rows;
      }
    );
    const primary = rows[0] ?? null;
    return reply.send({
      configured: Boolean(config.TIDE_GOOGLE_CLIENT_ID && config.TIDE_GOOGLE_CLIENT_SECRET),
      connected: rows.length > 0,
      email: primary?.google_email ?? null,
      expiresAt: primary ? new Date(primary.expires_at).getTime() : null,
      accounts: rows.map((r) => ({
        email: r.google_email,
        expiresAt: new Date(r.expires_at).getTime(),
      })),
      callbackUrl: getCallbackUrl(req),
    });
  });

  const StartOAuthSchema = z.object({
    returnUrl: z.string().optional(),
  });

  app.post("/api/tide/google/start", async (req, reply) => {
    const principal = await requirePrincipal(req, reply);
    if (!principal) return;

    if (!config.TIDE_GOOGLE_CLIENT_ID || !config.TIDE_GOOGLE_CLIENT_SECRET) {
      return reply.code(503).send({
        error: "TIDE_GOOGLE_CLIENT_ID and TIDE_GOOGLE_CLIENT_SECRET are not set in trainengine.app .env yet.",
      });
    }

    const parsed = StartOAuthSchema.safeParse(req.body ?? {});
    const safeReturnUrl = isAllowedReturnUrl(parsed.success ? parsed.data.returnUrl : undefined);
    const callbackUrl = getCallbackUrl(req);

    const stateToken = signStatePayload(
      {
        clientId: principal.clientId,
        trainerId: principal.trainerId,
        returnUrl: safeReturnUrl,
        exp: Date.now() + 10 * 60 * 1000,
      },
      config.OAUTH_STATE_SECRET
    );

    const params = new URLSearchParams({
      client_id: config.TIDE_GOOGLE_CLIENT_ID,
      redirect_uri: callbackUrl,
      response_type: "code",
      scope: TIDE_GOOGLE_SCOPES,
      access_type: "offline",
      include_granted_scopes: "true",
      prompt: "select_account consent",
      state: stateToken,
    });

    return reply.send({
      authUrl: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
      callbackUrl,
    });
  });

  app.get("/api/tide/google/callback", async (req, reply) => {
    const query = (req.query as Record<string, string | undefined>) ?? {};
    const code = query.code;
    const rawState = query.state;
    const oauthErr = query.error;

    if (oauthErr) {
      return reply
        .code(400)
        .type("text/html; charset=utf-8")
        .send(`<!doctype html><html><body style="font-family:sans-serif;padding:32px"><h2>Google sign-in cancelled</h2><p>${oauthErr}</p></body></html>`);
    }
    if (!code || !rawState) {
      return reply.code(400).send({ error: "Missing OAuth code or state" });
    }

    const state = verifyStatePayload<{
      clientId: string;
      trainerId: string;
      returnUrl?: string | null;
      exp: number;
    }>(rawState, config.OAUTH_STATE_SECRET);

    if (!state || state.exp < Date.now()) {
      return reply.code(400).send({ error: "OAuth state expired or invalid. Please try connecting again." });
    }

    const callbackUrl = getCallbackUrl(req);
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: config.TIDE_GOOGLE_CLIENT_ID,
        client_secret: config.TIDE_GOOGLE_CLIENT_SECRET,
        redirect_uri: callbackUrl,
        grant_type: "authorization_code",
      }),
    });

    if (!tokenRes.ok) {
      const errBody = await tokenRes.text();
      return reply.code(502).send({ error: `Google token exchange failed: ${errBody.slice(0, 260)}` });
    }

    const tokenJson = (await tokenRes.json()) as {
      access_token: string;
      refresh_token?: string;
      expires_in?: number;
      scope?: string;
    };

    let googleEmail = "primary";
    try {
      const infoRes = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
        headers: { Authorization: `Bearer ${tokenJson.access_token}` },
      });
      if (infoRes.ok) {
        const info = (await infoRes.json()) as { email?: string };
        if (info.email && info.email.trim()) {
          googleEmail = info.email.trim().toLowerCase();
        }
      }
    } catch {
      // Fallback to primary
    }

    const expiresAt = new Date(Date.now() + (tokenJson.expires_in ?? 3600) * 1000);
    const accessEnc = encryptSecret(tokenJson.access_token, config.SESSION_SECRET);
    const refreshEnc = tokenJson.refresh_token
      ? encryptSecret(tokenJson.refresh_token, config.SESSION_SECRET)
      : null;

    await withRlsTx(
      { role: "client", trainerId: state.trainerId, userId: state.clientId },
      async (db) => {
        await db.query(
          `INSERT INTO tide_google_connections (
             client_id, trainer_id, google_email, access_token_enc, refresh_token_enc, expires_at, scopes, updated_at
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, now())
           ON CONFLICT (client_id, google_email) DO UPDATE
           SET access_token_enc = EXCLUDED.access_token_enc,
               refresh_token_enc = COALESCE(EXCLUDED.refresh_token_enc, tide_google_connections.refresh_token_enc),
               expires_at = EXCLUDED.expires_at,
               scopes = EXCLUDED.scopes,
               updated_at = now()`,
          [state.clientId, state.trainerId, googleEmail, accessEnc, refreshEnc, expiresAt, tokenJson.scope ?? TIDE_GOOGLE_SCOPES]
        );
      }
    );

    if (state.returnUrl) {
      const sep = state.returnUrl.includes("?") ? "&" : "?";
      return reply.redirect(`${state.returnUrl}${sep}tide_google=connected&email=${encodeURIComponent(googleEmail)}`);
    }

    return reply
      .type("text/html; charset=utf-8")
      .send(
        `<!doctype html><html><body style="font-family:sans-serif;background:#FDF9F3;color:#1C1C18;padding:40px;text-align:center"><h2>Google Account Connected!</h2><p>${googleEmail} is now linked to Maede. You can return to the app now.</p></body></html>`
      );
  });

  async function refreshConnectionRow(
    principal: ResolvedApiPrincipal,
    row: {
      google_email: string;
      access_token_enc: string;
      refresh_token_enc: string | null;
      expires_at: string;
    }
  ): Promise<{ email: string; accessToken: string; expiresAt: number } | null> {
    let accessToken = decryptSecret(row.access_token_enc, config.SESSION_SECRET);
    let expiresAtMs = new Date(row.expires_at).getTime();

    if (expiresAtMs - Date.now() < 120_000 && row.refresh_token_enc) {
      const refreshToken = decryptSecret(row.refresh_token_enc, config.SESSION_SECRET);
      const refreshRes = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          client_id: config.TIDE_GOOGLE_CLIENT_ID,
          client_secret: config.TIDE_GOOGLE_CLIENT_SECRET,
          refresh_token: refreshToken,
          grant_type: "refresh_token",
        }),
      });

      if (refreshRes.ok) {
        const refreshed = (await refreshRes.json()) as { access_token: string; expires_in?: number };
        accessToken = refreshed.access_token;
        expiresAtMs = Date.now() + (refreshed.expires_in ?? 3600) * 1000;
        const nextEnc = encryptSecret(accessToken, config.SESSION_SECRET);
        await withRlsTx(
          { role: "client", trainerId: principal.trainerId, userId: principal.clientId },
          async (db) => {
            await db.query(
              `UPDATE tide_google_connections
               SET access_token_enc = $1, expires_at = $2, updated_at = now()
               WHERE client_id = $3 AND google_email = $4`,
              [nextEnc, new Date(expiresAtMs), principal.clientId, row.google_email]
            );
          }
        );
      } else {
        return null;
      }
    }

    return {
      email: row.google_email,
      accessToken,
      expiresAt: expiresAtMs,
    };
  }

  // Return fresh tokens for ALL connected Google accounts
  app.get("/api/tide/google/tokens", async (req, reply) => {
    const principal = await requirePrincipal(req, reply);
    if (!principal) return;

    const rows = await withRlsTx(
      { role: "client", trainerId: principal.trainerId, userId: principal.clientId },
      async (db) => {
        const res = await db.query<{
          google_email: string;
          access_token_enc: string;
          refresh_token_enc: string | null;
          expires_at: string;
        }>(
          `SELECT google_email, access_token_enc, refresh_token_enc, expires_at
           FROM tide_google_connections
           WHERE client_id = $1
           ORDER BY updated_at DESC`,
          [principal.clientId]
        );
        return res.rows;
      }
    );

    const accounts: Array<{ email: string; accessToken: string; expiresAt: number }> = [];
    const expiredEmails: string[] = [];
    for (const row of rows) {
      const refreshed = await refreshConnectionRow(principal, row);
      if (refreshed) accounts.push(refreshed);
      else expiredEmails.push(row.google_email);
    }

    return reply.send({ accounts, expiredEmails });
  });

  app.get("/api/tide/google/token", async (req, reply) => {
    const principal = await requirePrincipal(req, reply);
    if (!principal) return;
    const requestedEmail = String(((req.query as Record<string, string | undefined>) ?? {}).email || "")
      .trim()
      .toLowerCase();

    const row = await withRlsTx(
      { role: "client", trainerId: principal.trainerId, userId: principal.clientId },
      async (db) => {
        const res = requestedEmail
          ? await db.query<{
              google_email: string;
              access_token_enc: string;
              refresh_token_enc: string | null;
              expires_at: string;
            }>(
              `SELECT google_email, access_token_enc, refresh_token_enc, expires_at
               FROM tide_google_connections
               WHERE client_id = $1 AND LOWER(google_email) = $2
               LIMIT 1`,
              [principal.clientId, requestedEmail]
            )
          : await db.query<{
              google_email: string;
              access_token_enc: string;
              refresh_token_enc: string | null;
              expires_at: string;
            }>(
              `SELECT google_email, access_token_enc, refresh_token_enc, expires_at
               FROM tide_google_connections
               WHERE client_id = $1
               ORDER BY updated_at DESC
               LIMIT 1`,
              [principal.clientId]
            );
        return res.rows[0] ?? null;
      }
    );

    if (!row) {
      return reply.code(404).send({ error: "Google account not connected yet." });
    }

    const refreshed = await refreshConnectionRow(principal, row);
    if (!refreshed) {
      return reply.code(401).send({ error: "Google refresh token expired. Please reconnect Google in Settings." });
    }

    return reply.send(refreshed);
  });

  app.delete("/api/tide/google/disconnect", async (req, reply) => {
    const principal = await requirePrincipal(req, reply);
    if (!principal) return;
    const targetEmail = String(((req.query as Record<string, string | undefined>) ?? {}).email || "")
      .trim()
      .toLowerCase();
    await withRlsTx(
      { role: "client", trainerId: principal.trainerId, userId: principal.clientId },
      async (db) => {
        if (targetEmail) {
          await db.query(
            `DELETE FROM tide_google_connections WHERE client_id = $1 AND LOWER(google_email) = $2`,
            [principal.clientId, targetEmail]
          );
        } else {
          await db.query(`DELETE FROM tide_google_connections WHERE client_id = $1`, [principal.clientId]);
        }
      }
    );
    return reply.send({ ok: true });
  });

  // =========================================================================
  // 2B. SERVER-SIDE GEMINI PROXY (uses GEMINI_API_KEY from trainengine .env)
  // =========================================================================
  app.get("/api/tide/gemini/models", async (req, reply) => {
    const principal = await requirePrincipal(req, reply);
    if (!principal) return;
    const key = (config.GEMINI_API_KEY || "").trim();
    if (!key) {
      return reply.code(503).send({ error: "GEMINI_API_KEY is not configured in TrainEngine .env" });
    }
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(key)}`
    );
    const text = await res.text();
    if (!res.ok) {
      return reply.code(res.status).send({ error: `Gemini models error: ${text.slice(0, 300)}` });
    }
    reply.header("Content-Type", "application/json; charset=utf-8");
    return reply.send(text);
  });

  app.post("/api/tide/gemini/generate", async (req, reply) => {
    const principal = await requirePrincipal(req, reply);
    if (!principal) return;
    const key = (config.GEMINI_API_KEY || "").trim();
    if (!key) {
      return reply.code(503).send({ error: "GEMINI_API_KEY is not configured in TrainEngine .env" });
    }
    const body = (req.body ?? {}) as {
      model?: string;
      system_instruction?: unknown;
      contents?: unknown;
      generationConfig?: unknown;
    };
    const rawModel = String(body.model || config.GEMINI_TEXT_MODEL || "gemini-flash-latest").trim();
    const safeModel = /^[a-zA-Z0-9._-]+$/.test(rawModel) ? rawModel : "gemini-flash-latest";

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(safeModel)}:generateContent?key=${encodeURIComponent(key)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(body.system_instruction ? { system_instruction: body.system_instruction } : {}),
          contents: body.contents ?? [],
          generationConfig: body.generationConfig ?? {
            temperature: 0.2,
            responseMimeType: "application/json",
          },
        }),
      }
    );
    const text = await res.text();
    if (!res.ok) {
      return reply.code(res.status).send({ error: `Gemini API error: ${text.slice(0, 300)}` });
    }
    reply.header("Content-Type", "application/json; charset=utf-8");
    return reply.send(text);
  });

  // =========================================================================
  // 3. 51-TOOL STREAMABLE HTTP MCP SERVER (/api/tide/mcp)
  // =========================================================================
  app.post("/api/tide/mcp", async (req, reply) => {
    const principal = await requirePrincipal(req, reply);
    if (!principal) return;

    const rpc = (req.body ?? {}) as {
      jsonrpc?: string;
      id?: string | number | null;
      method?: string;
      params?: Record<string, unknown>;
    };

    const id = rpc.id ?? null;

    try {
      if (rpc.method === "initialize") {
        return reply.send({
          jsonrpc: "2.0",
          id,
          result: {
            protocolVersion: "2025-03-26",
            capabilities: { tools: {} },
            serverInfo: { name: "tide-calendar", version: "1.0.0" },
          },
        });
      }

      if (rpc.method === "notifications/initialized" || rpc.method === "ping") {
        return reply.send({ jsonrpc: "2.0", id, result: {} });
      }

      if (rpc.method === "tools/list") {
        return reply.send({
          jsonrpc: "2.0",
          id,
          result: { tools: MCP_TOOLS },
        });
      }

      if (rpc.method === "tools/call") {
        const toolName = String(rpc.params?.name ?? "");
        const toolArgs = (rpc.params?.arguments ?? {}) as Record<string, unknown>;
        const data = await executeMcpTool(principal, toolName, toolArgs);
        return reply.send({
          jsonrpc: "2.0",
          id,
          result: {
            content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
          },
        });
      }

      return reply.code(400).send({
        jsonrpc: "2.0",
        id,
        error: { code: -32601, message: `Unsupported MCP method: ${rpc.method ?? "unknown"}` },
      });
    } catch (err) {
      return reply.send({
        jsonrpc: "2.0",
        id,
        error: { code: -32000, message: err instanceof Error ? err.message : "MCP tool error" },
      });
    }
  });
}
