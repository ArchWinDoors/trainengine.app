import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Icon } from "../components/Icon";
import { useApp } from "../context/AppContext";
import { apiFetch } from "../lib/api";
import { PlatformExerciseLibraryTab } from "./PlatformExerciseLibraryTab";
import { PlatformGoalCategoriesTab } from "./PlatformGoalCategoriesTab";
import { PlatformTrainersTab, type TrainerRow } from "./PlatformTrainersTab";

type PlatformTab = "trainers" | "exercises" | "goals" | "system";

const NAV_ITEMS: Array<{ id: PlatformTab; label: string; icon: string; subtitle: string }> = [
  { id: "trainers", label: "Trainers & Domains", icon: "storefront", subtitle: "Accounts, emails & DNS" },
  { id: "exercises", label: "Exercise Library", icon: "fitness_center", subtitle: "Global animations & videos" },
  { id: "goals", label: "Goal Categories", icon: "flag", subtitle: "Categories & habit presets" },
  { id: "system", label: "Maintenance & System", icon: "tune", subtitle: "503 light switch & status" },
];

export function PlatformDashboardPage() {
  const { logout, refreshSession } = useApp();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const [activeTab, setActiveTab] = useState<PlatformTab>("trainers");
  const [createOpen, setCreateOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [maintEnabled, setMaintEnabled] = useState(false);
  const [maintMessage, setMaintMessage] = useState("");

  const { data: trainersData } = useQuery({
    queryKey: ["platform-trainers"],
    queryFn: () =>
      apiFetch<{ trainers: TrainerRow[]; platformDomain?: string; cnameTarget?: string }>(
        "/api/platform/trainers"
      ),
  });

  const { data: exercisesData } = useQuery({
    queryKey: ["platform-exercises"],
    queryFn: () => apiFetch<{ exercises: Array<{ id: string }> }>("/api/platform/library/exercises"),
  });

  const { data: goalsData } = useQuery({
    queryKey: ["platform-goal-categories"],
    queryFn: () =>
      apiFetch<{ categories: Array<{ id: string }>; habitTemplates: Array<{ id: string }> }>(
        "/api/platform/goal-categories"
      ),
  });

  const { data: maintData } = useQuery({
    queryKey: ["platform-maintenance"],
    queryFn: () =>
      apiFetch<{ maintenance: { enabled: boolean; message: string; updatedAt: string | null } }>(
        "/api/platform/maintenance"
      ),
  });

  useEffect(() => {
    if (!maintData) return;
    setMaintEnabled(maintData.maintenance.enabled);
    setMaintMessage(maintData.maintenance.message);
  }, [maintData]);

  const saveMaintenance = useMutation({
    mutationFn: (nextEnabled: boolean) =>
      apiFetch("/api/platform/maintenance", {
        method: "PUT",
        body: JSON.stringify({ enabled: nextEnabled, message: maintMessage }),
      }),
    onSuccess: async (_res, nextEnabled) => {
      setMaintEnabled(nextEnabled);
      await qc.invalidateQueries({ queryKey: ["platform-maintenance"] });
      await refreshSession();
      setNotice(
        nextEnabled
          ? "Maintenance Mode ENABLED — public visitors now receive HTTP 503."
          : "Maintenance Mode DISABLED — platform is live and accepting traffic."
      );
    },
  });

  const trainers = trainersData?.trainers ?? [];
  const totalClients = trainers.reduce((acc, t) => acc + (t.client_count || 0), 0);
  const platformDomain = trainersData?.platformDomain ?? "trainengine.app";
  const cnameTarget = trainersData?.cnameTarget ?? `proxy.${platformDomain}`;

  return (
    <div className="min-h-dvh bg-surface text-on-surface flex flex-col">
      {/* Top Bar */}
      <header className="sticky top-0 z-20 border-b border-outline-subtle bg-[#151517]/95 backdrop-blur-md px-5 lg:px-8 py-3.5">
        <div className="max-w-[1440px] mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <img
              src="/brand/trainengine-dark.jpeg"
              alt="TrainEngine"
              className="h-9 w-auto rounded-lg object-contain"
            />
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base sm:text-lg font-bold tracking-tight">TrainEngine Admin</h1>
                <button
                  type="button"
                  onClick={() => setActiveTab("system")}
                  className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full font-mono text-[10px] font-semibold cursor-pointer ${
                    maintEnabled
                      ? "bg-warning/20 text-warning border border-warning/40"
                      : "bg-success-tint text-success border border-success/30"
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      maintEnabled ? "bg-warning" : "bg-success"
                    }`}
                  />
                  {maintEnabled ? "503 MAINTENANCE" : "LIVE"}
                </button>
              </div>
              <div className="text-xs font-mono text-on-surface-muted">{platformDomain}</div>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                setActiveTab("trainers");
                setCreateOpen(true);
              }}
              className="h-9 sm:h-10 px-4 sm:px-5 rounded-full bg-primary hover:bg-primary-hover text-on-primary text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Icon name="add_business" size={18} />
              <span className="hidden sm:inline">Register Trainer</span>
              <span className="sm:hidden">New Trainer</span>
            </button>
            <button
              type="button"
              onClick={async () => {
                await logout();
                navigate("/login", { replace: true });
              }}
              className="h-9 sm:h-10 px-3.5 sm:px-4 rounded-full bg-surface-card border border-outline-subtle text-xs font-semibold text-on-surface-secondary hover:text-destructive cursor-pointer"
            >
              Sign Out
            </button>
          </div>
        </div>
      </header>

      <div className="flex-1 max-w-[1440px] w-full mx-auto flex flex-col lg:flex-row">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:flex w-64 shrink-0 border-r border-outline-subtle bg-[#141416] p-5 flex-col gap-2">
          <div className="px-3 pb-2 text-[11px] font-semibold uppercase tracking-wider text-on-surface-muted">
            Platform Console
          </div>
          {NAV_ITEMS.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full text-left px-3.5 py-3 rounded-2xl flex items-center gap-3 transition-colors cursor-pointer ${
                  active
                    ? "bg-primary-tint text-primary border border-primary-border"
                    : "text-on-surface-secondary hover:bg-surface-card hover:text-on-surface border border-transparent"
                }`}
              >
                <Icon name={item.icon} size={20} filled={active} />
                <div className="min-w-0">
                  <div className="text-sm font-semibold leading-tight">{item.label}</div>
                  <div className="text-[11px] text-on-surface-muted truncate mt-0.5">
                    {item.subtitle}
                  </div>
                </div>
              </button>
            );
          })}
        </aside>

        {/* Mobile Tab Strip */}
        <nav className="lg:hidden border-b border-outline-subtle bg-[#141416] px-4 py-2.5 flex gap-2 overflow-x-auto">
          {NAV_ITEMS.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`h-9 px-3.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer ${
                  active
                    ? "bg-primary text-on-primary"
                    : "bg-surface-card border border-outline-subtle text-on-surface-secondary"
                }`}
              >
                <Icon name={item.icon} size={16} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Main Workspace */}
        <main className="flex-1 min-w-0 px-5 lg:px-8 py-6 lg:py-8 flex flex-col gap-6">
          {/* KPI Summary Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <button
              type="button"
              onClick={() => setActiveTab("trainers")}
              className="text-left bg-surface-card border border-outline-subtle hover:border-outline-strong rounded-2xl p-4 transition-colors cursor-pointer"
            >
              <div className="text-xs text-on-surface-muted font-medium">Registered Trainers</div>
              <div className="text-2xl font-bold tabular-nums mt-1">{trainers.length}</div>
            </button>
            <div className="bg-surface-card border border-outline-subtle rounded-2xl p-4">
              <div className="text-xs text-on-surface-muted font-medium">Active Clients</div>
              <div className="text-2xl font-bold tabular-nums mt-1">{totalClients}</div>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab("exercises")}
              className="text-left bg-surface-card border border-outline-subtle hover:border-outline-strong rounded-2xl p-4 transition-colors cursor-pointer"
            >
              <div className="text-xs text-on-surface-muted font-medium">Global Exercises</div>
              <div className="text-2xl font-bold tabular-nums mt-1">
                {exercisesData?.exercises.length ?? 0}
              </div>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("goals")}
              className="text-left bg-surface-card border border-outline-subtle hover:border-outline-strong rounded-2xl p-4 transition-colors cursor-pointer"
            >
              <div className="text-xs text-on-surface-muted font-medium">Goal Categories</div>
              <div className="text-2xl font-bold tabular-nums mt-1">
                {goalsData?.categories.length ?? 0}
              </div>
            </button>
          </div>

          {notice && (
            <div className="p-4 rounded-2xl bg-primary-tint border border-primary-border text-primary text-sm flex items-center justify-between gap-3">
              <span>{notice}</span>
              <button type="button" onClick={() => setNotice(null)} className="cursor-pointer">
                <Icon name="close" size={18} />
              </button>
            </div>
          )}

          {activeTab === "trainers" && (
            <PlatformTrainersTab
              trainers={trainers}
              platformDomain={platformDomain}
              cnameTarget={cnameTarget}
              createOpen={createOpen}
              onCloseCreate={() => setCreateOpen(false)}
              onNotice={(m) => setNotice(m)}
            />
          )}

          {activeTab === "exercises" && (
            <PlatformExerciseLibraryTab onNotice={(m) => setNotice(m)} />
          )}

          {activeTab === "goals" && (
            <PlatformGoalCategoriesTab onNotice={(m) => setNotice(m)} />
          )}

          {activeTab === "system" && (
            <div className="flex flex-col gap-5">
              <div>
                <h2 className="text-xl font-bold tracking-tight">Maintenance &amp; System Controls</h2>
                <p className="text-sm text-on-surface-secondary">
                  Control platform-wide availability and inspect infrastructure defaults.
                </p>
              </div>

              {/* Maintenance Mode "Light Switch" Panel */}
              <section
                className={`rounded-3xl p-6 border flex flex-col lg:flex-row lg:items-center justify-between gap-6 ${
                  maintEnabled
                    ? "bg-warning/10 border-warning/40"
                    : "bg-surface-card border-outline-subtle"
                }`}
              >
                <div className="flex flex-col gap-2 max-w-2xl flex-1">
                  <div className="flex items-center gap-2.5">
                    <span
                      className={`px-3 py-1 rounded-full font-mono text-xs font-semibold ${
                        maintEnabled
                          ? "bg-warning/20 text-warning border border-warning/40"
                          : "bg-success-tint text-success border border-success/30"
                      }`}
                    >
                      {maintEnabled ? "503 • MAINTENANCE MODE ON" : "LIVE • ACCEPTING TRAFFIC"}
                    </span>
                    <span className="text-xs text-on-surface-muted">Platform Light Switch</span>
                  </div>
                  <h3 className="text-xl font-bold">Site Maintenance Mode</h3>
                  <p className="text-sm text-on-surface-secondary">
                    Flip this switch to immediately serve the HTTP 503 Maintenance page across all trainer
                    domains while allowing Platform Admins to stay signed in.
                  </p>
                  <div className="flex gap-2 mt-1">
                    <input
                      value={maintMessage}
                      onChange={(e) => setMaintMessage(e.target.value)}
                      placeholder="Maintenance banner message shown to visitors…"
                      className="flex-1 h-10 rounded-xl bg-surface-input border border-outline-subtle px-3.5 text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => saveMaintenance.mutate(maintEnabled)}
                      className="h-10 px-4 rounded-full bg-surface-card-elevated border border-outline-subtle text-xs font-semibold cursor-pointer"
                    >
                      Update Message
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={maintEnabled}
                    onClick={() => saveMaintenance.mutate(!maintEnabled)}
                    disabled={saveMaintenance.isPending}
                    className={`h-12 px-6 rounded-full font-semibold text-sm inline-flex items-center gap-2.5 transition-colors cursor-pointer ${
                      maintEnabled
                        ? "bg-success text-on-primary"
                        : "bg-destructive-tint text-destructive border border-destructive/40 hover:bg-destructive hover:text-on-primary"
                    }`}
                  >
                    <Icon name={maintEnabled ? "power_settings_new" : "build_circle"} size={20} />
                    <span>{maintEnabled ? "Disable Maintenance (Go Live)" : "Enable Maintenance Mode"}</span>
                  </button>
                </div>
              </section>

              <section className="bg-surface-card border border-outline-subtle rounded-2xl p-5 flex flex-col gap-2 text-sm">
                <h3 className="font-semibold">Domain &amp; Media Endpoints</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-on-surface-secondary">
                  <div className="p-3 rounded-xl bg-surface-card-elevated border border-outline-subtle">
                    <div className="text-on-surface-muted uppercase text-[10px] font-semibold">
                      Trainer Subdomain Pattern
                    </div>
                    <div className="font-mono text-on-surface mt-1">https://&lt;slug&gt;.{platformDomain}/login</div>
                  </div>
                  <div className="p-3 rounded-xl bg-surface-card-elevated border border-outline-subtle">
                    <div className="text-on-surface-muted uppercase text-[10px] font-semibold">
                      Custom Domain CNAME Target
                    </div>
                    <div className="font-mono text-on-surface mt-1">{cnameTarget}</div>
                  </div>
                </div>
              </section>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
