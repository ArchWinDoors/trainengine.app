import React, { useEffect, useState } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { Icon } from "../components/Icon";
import { useApp } from "../context/AppContext";
import { TrainerWalkthroughTour } from "./TrainerWalkthroughTour";

const ADMIN_NAV = [
  { to: "/admin", end: true, icon: "dashboard", label: "Overview", tourId: "nav-overview" },
  { to: "/admin/clients", icon: "group", label: "Clients", tourId: "nav-clients" },
  { to: "/admin/schemas", icon: "assignment", label: "Workout Plans", tourId: "nav-schemas" },
  { to: "/admin/checkins", icon: "fact_check", label: "Check-Ins", tourId: "nav-checkins" },
  { to: "/admin/exercises", icon: "fitness_center", label: "Exercise Library", tourId: "nav-exercises" },
  { to: "/admin/branding", icon: "palette", label: "Brand & Domain", tourId: "nav-branding" },
];

export function AdminLayout() {
  const { tenant, user, logout } = useApp();
  const navigate = useNavigate();

  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem("te_admin_sidebar_collapsed") === "1";
    } catch {
      return false;
    }
  });
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);

  const tourStorageKey = user?.id ? `te_trainer_tour_done_${user.id}` : "te_trainer_tour_done";

  // Automatically launch the interactive walkthrough once for new trainers
  useEffect(() => {
    if (!user || user.role !== "trainer") return;
    try {
      if (localStorage.getItem(tourStorageKey) === "1") return;
    } catch {
      return;
    }
    const timer = window.setTimeout(() => setTourOpen(true), 450);
    return () => window.clearTimeout(timer);
  }, [user?.id, user?.role, tourStorageKey]);

  function closeTour() {
    setTourOpen(false);
    try {
      localStorage.setItem(tourStorageKey, "1");
    } catch {
      // Ignore storage errors
    }
  }

  function startTour() {
    setDrawerOpen(false);
    setTourOpen(true);
  }

  function toggleCollapsed() {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("te_admin_sidebar_collapsed", next ? "1" : "0");
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }

  async function handleLogout() {
    await logout();
    navigate("/login", { replace: true });
  }

  const brandIcon = tenant?.iconUrl ? (
    <div className="w-10 h-10 rounded-xl bg-primary-tint border border-primary-border text-primary flex items-center justify-center overflow-hidden shrink-0">
      <img src={tenant.iconUrl} alt={tenant.brandName} className="w-full h-full object-contain p-1" />
    </div>
  ) : (
    <div className="w-10 h-10 rounded-xl bg-primary-tint border border-primary-border text-primary flex items-center justify-center overflow-hidden shrink-0">
      <Icon name="bolt" size={22} filled />
    </div>
  );

  return (
    <div className="min-h-dvh w-full max-w-full overflow-x-clip bg-surface text-on-surface flex">
      {/* Desktop Collapsible Sidebar (260px expanded <-> 76px minimized) */}
      <aside
        className={`hidden lg:flex flex-col shrink-0 bg-[#151517] border-r border-outline-subtle sticky top-0 h-dvh justify-between transition-[width] duration-200 ease-out ${
          collapsed ? "w-[76px] p-3" : "w-[260px] p-4"
        }`}
      >
        <div className="flex flex-col gap-5">
          <div className={`flex items-center ${collapsed ? "justify-center" : "justify-between gap-2"} pt-1`}>
            {!collapsed && (
              <div className="flex items-center gap-3 min-w-0 px-1">
                {tenant?.logoUrl ? (
                  <div className="flex flex-col gap-1 min-w-0">
                    <img
                      src={tenant.logoUrl}
                      alt={tenant.brandName}
                      className="max-h-11 w-auto max-w-[172px] object-contain object-left"
                    />
                  </div>
                ) : (
                  <>
                    {brandIcon}
                    <div className="min-w-0">
                      <div className="font-bold text-base truncate">{tenant?.brandName ?? "Studio"}</div>
                      <div className="text-[11px] font-mono text-on-surface-muted truncate">
                        {tenant?.hostname}
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={toggleCollapsed}
              title={collapsed ? "Expand side menu" : "Minimize side menu"}
              aria-label={collapsed ? "Expand side menu" : "Minimize side menu"}
              className="w-9 h-9 rounded-xl bg-surface-card hover:bg-surface-card-elevated border border-outline-subtle flex items-center justify-center text-on-surface-secondary hover:text-on-surface shrink-0 cursor-pointer transition-colors"
            >
              <Icon name={collapsed ? "chevron_right" : "chevron_left"} size={20} />
            </button>
          </div>

          <nav aria-label="Trainer Admin" className="flex flex-col gap-1">
            {ADMIN_NAV.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                data-tour={item.tourId}
                title={collapsed ? item.label : undefined}
                className={({ isActive }) =>
                  `h-11 rounded-xl flex items-center text-sm font-medium transition-colors ${
                    collapsed ? "justify-center px-0" : "gap-3 px-3"
                  } ${
                    isActive
                      ? "bg-primary-tint text-primary border border-primary-border"
                      : "text-on-surface-secondary hover:text-on-surface hover:bg-surface-card"
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <Icon name={item.icon} size={20} filled={isActive} />
                    {!collapsed && <span className="truncate">{item.label}</span>}
                  </>
                )}
              </NavLink>
            ))}
          </nav>
        </div>

        <div className="border-t border-outline-subtle pt-4 flex flex-col gap-3">
          <button
            type="button"
            onClick={startTour}
            title="Start interactive Studio Walkthrough"
            className={`h-9 rounded-xl bg-primary-tint/60 hover:bg-primary-tint border border-primary-border text-primary text-xs font-semibold flex items-center cursor-pointer transition-colors ${
              collapsed ? "justify-center px-0" : "gap-2 px-3"
            }`}
          >
            <Icon name="explore" size={17} />
            {!collapsed && <span>Studio Walkthrough</span>}
          </button>

          <div className={`flex items-center ${collapsed ? "justify-center" : "justify-between gap-2 px-1"}`}>
            {!collapsed && (
              <div className="min-w-0">
                <div className="text-sm font-semibold truncate">{user?.fullName}</div>
                <div className="text-xs text-on-surface-muted truncate">{user?.email}</div>
              </div>
            )}
            <button
              type="button"
              onClick={() => void handleLogout()}
              title="Sign out"
              aria-label="Sign out"
              className="w-9 h-9 rounded-full bg-surface-card hover:bg-destructive-tint hover:text-destructive flex items-center justify-center text-on-surface-secondary transition-colors cursor-pointer shrink-0"
            >
              <Icon name="logout" size={18} />
            </button>
          </div>
          {!collapsed && (
            <div className="px-2 text-[11px] text-on-surface-muted flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-primary" />
              <span>Powered by TrainEngine</span>
            </div>
          )}
        </div>
      </aside>

      {/* Mobile / Tablet Slide-Out Side Menu Drawer */}
      <div
        className={`lg:hidden fixed inset-0 z-50 transition-opacity duration-200 ${
          drawerOpen ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
        }`}
        aria-hidden={!drawerOpen}
      >
        <div
          className="absolute inset-0 bg-black/65 backdrop-blur-sm"
          onClick={() => setDrawerOpen(false)}
        />
        <aside
          className={`absolute top-0 left-0 bottom-0 w-[272px] max-w-[82vw] bg-[#151517] border-r border-outline-subtle px-4 pt-[calc(env(safe-area-inset-top,0px)+1rem)] pb-[calc(env(safe-area-inset-bottom,0px)+1rem)] flex flex-col justify-between shadow-2xl transition-transform duration-200 ease-out ${
            drawerOpen ? "translate-x-0" : "-translate-x-full"
          }`}
        >
          <div className="flex flex-col gap-5">
            <div className="flex items-center justify-between gap-2 px-1">
              <div className="flex items-center gap-2.5 min-w-0">
                {tenant?.logoUrl ? (
                  <img
                    src={tenant.logoUrl}
                    alt={tenant.brandName}
                    className="max-h-10 w-auto max-w-[175px] object-contain object-left"
                  />
                ) : (
                  <>
                    {brandIcon}
                    <span className="font-bold text-base truncate">{tenant?.brandName ?? "Studio"}</span>
                  </>
                )}
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close side menu"
                className="w-9 h-9 rounded-full bg-surface-card border border-outline-subtle flex items-center justify-center text-on-surface-secondary cursor-pointer"
              >
                <Icon name="close" size={18} />
              </button>
            </div>

            <nav aria-label="Trainer Admin Mobile" className="flex flex-col gap-1">
              {ADMIN_NAV.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  onClick={() => setDrawerOpen(false)}
                  className={({ isActive }) =>
                    `h-11 px-3 rounded-xl flex items-center gap-3 text-sm font-medium transition-colors ${
                      isActive
                        ? "bg-primary-tint text-primary border border-primary-border"
                        : "text-on-surface-secondary hover:text-on-surface hover:bg-surface-card"
                    }`
                  }
                >
                  {({ isActive }) => (
                    <>
                      <Icon name={item.icon} size={20} filled={isActive} />
                      <span>{item.label}</span>
                    </>
                  )}
                </NavLink>
              ))}
            </nav>
          </div>

          <div className="border-t border-outline-subtle pt-4 flex flex-col gap-3">
            <button
              type="button"
              onClick={startTour}
              className="h-10 px-3 rounded-xl bg-primary-tint/60 hover:bg-primary-tint border border-primary-border text-primary text-xs font-semibold flex items-center gap-2 cursor-pointer"
            >
              <Icon name="explore" size={18} />
              <span>Studio Walkthrough</span>
            </button>

            <div className="flex items-center justify-between gap-2 px-1">
              <div className="min-w-0">
                <div className="text-sm font-semibold truncate">{user?.fullName}</div>
                <div className="text-xs text-on-surface-muted truncate">{user?.email}</div>
              </div>
              <button
                type="button"
                onClick={() => void handleLogout()}
                aria-label="Sign out"
                className="w-9 h-9 rounded-full bg-surface-card hover:bg-destructive-tint hover:text-destructive flex items-center justify-center text-on-surface-secondary cursor-pointer shrink-0"
              >
                <Icon name="logout" size={18} />
              </button>
            </div>
          </div>
        </aside>
      </div>

      {/* Main Fluid Workspace */}
      <div className="flex-1 min-w-0 max-w-full overflow-x-clip flex flex-col">
        {/* Mobile/Tablet Top Bar with Slide-Out Menu Trigger */}
        <header className="lg:hidden sticky top-0 z-30 bg-[#151517]/95 backdrop-blur border-b border-outline-subtle pt-safe">
          <div className="px-4 h-14 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                aria-label="Open side menu"
                className="w-9 h-9 rounded-xl bg-surface-card border border-outline-subtle flex items-center justify-center text-on-surface cursor-pointer shrink-0"
              >
                <Icon name="menu" size={20} />
              </button>
              <span className="font-bold text-sm truncate">{tenant?.brandName ?? "Studio Admin"}</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={startTour}
                title="Studio Walkthrough"
                aria-label="Studio Walkthrough"
                className="h-8 px-2.5 rounded-full bg-primary-tint border border-primary-border text-primary text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <Icon name="explore" size={15} />
                <span>Tour</span>
              </button>
              <button
                type="button"
                onClick={() => void handleLogout()}
                aria-label="Sign out"
                className="w-8 h-8 rounded-full bg-surface-card text-on-surface-secondary hover:text-destructive flex items-center justify-center cursor-pointer shrink-0"
              >
                <Icon name="logout" size={16} />
              </button>
            </div>
          </div>
        </header>

        <main data-tour="main-workspace" className="w-full max-w-[1440px] mx-auto px-4 lg:px-8 py-6 flex-1">
          {user?.isDemoTrainer && (
            <div className="mb-5 rounded-2xl bg-primary-tint/50 border border-primary-border px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-7 h-7 rounded-xl bg-primary text-on-primary flex items-center justify-center shrink-0">
                  <Icon name="science" size={16} />
                </span>
                <div className="min-w-0">
                  <span className="font-bold text-primary">Interactive Demo Sandbox</span>
                  <span className="text-on-surface-secondary ml-1.5">
                    Build &amp; assign workout plans, add trainer notes, and review check-ins freely. Outbound emails, uploads, branding/domain changes, and client deletions are locked.
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={startTour}
                className="h-7 px-3 rounded-full bg-primary text-on-primary text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
              >
                <Icon name="explore" size={14} />
                <span>Guided Tour</span>
              </button>
            </div>
          )}
          <Outlet />
        </main>
      </div>

      <TrainerWalkthroughTour
        open={tourOpen}
        brandName={tenant?.brandName ?? "TrainEngine"}
        onClose={closeTour}
      />
    </div>
  );
}
