import React, { useEffect, useState } from "react";
import { NavLink, Outlet } from "react-router-dom";
import { CLIENT_WALKTHROUGH_STEPS, SpotlightTour } from "../admin/TrainerWalkthroughTour";
import { Icon } from "../components/Icon";
import { UserAvatar } from "../components/UserAvatar";
import { useApp } from "../context/AppContext";

const NAV_ITEMS = [
  { to: "/app", end: true, icon: "home", label: "Home", tourId: "client-nav-home" },
  { to: "/app/workouts", icon: "fitness_center", label: "Workouts", tourId: "client-nav-workouts" },
  { to: "/app/habits", icon: "spa", label: "Habits", tourId: "client-nav-habits" },
  { to: "/app/nutrition", icon: "nutrition", label: "Nutrition", tourId: "client-nav-nutrition" },
  { to: "/app/profile", icon: "person", label: "Profile", tourId: "client-nav-profile" },
];

export function ClientLayout() {
  const { user, tenant } = useApp();
  const [railCollapsed, setRailCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem("te_client_rail_collapsed") === "1";
    } catch {
      return false;
    }
  });
  const [clientTourOpen, setClientTourOpen] = useState(false);

  const clientTourKey = user?.id ? `te_client_tour_done_${user.id}` : "te_client_tour_done";

  useEffect(() => {
    if (!user || user.role !== "client") return;
    try {
      if (localStorage.getItem(clientTourKey) === "1") return;
    } catch {
      return;
    }
    const timer = window.setTimeout(() => setClientTourOpen(true), 500);
    return () => window.clearTimeout(timer);
  }, [user?.id, user?.role, clientTourKey]);

  useEffect(() => {
    const onOpenTour = () => setClientTourOpen(true);
    window.addEventListener("te:open-client-tour", onOpenTour);
    return () => window.removeEventListener("te:open-client-tour", onOpenTour);
  }, []);

  function closeClientTour() {
    setClientTourOpen(false);
    try {
      localStorage.setItem(clientTourKey, "1");
    } catch {
      // Ignore storage errors
    }
  }

  function toggleRail() {
    setRailCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("te_client_rail_collapsed", next ? "1" : "0");
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }

  return (
    <div className="min-h-dvh w-full max-w-full overflow-x-clip bg-surface text-on-surface flex">
      {/* Desktop Collapsible Left Navigation Rail */}
      <aside
        className={`hidden md:flex flex-col shrink-0 border-r border-outline-subtle bg-[#151517] px-3 py-5 sticky top-0 h-dvh justify-between transition-[width] duration-200 ${
          railCollapsed ? "w-[74px]" : "w-20 lg:w-56"
        }`}
      >
        <div className="flex flex-col gap-6">
          <div className={`flex items-center ${railCollapsed ? "justify-center" : "justify-between gap-2 px-2"}`}>
            {!railCollapsed && (
              <div className="flex items-center gap-2.5 min-w-0">
                {tenant?.logoUrl ? (
                  <>
                    {/* Compact square icon on md narrow rail; wide logo on lg expanded rail */}
                    {tenant.iconUrl ? (
                      <div className="lg:hidden w-10 h-10 rounded-xl bg-primary-tint border border-primary-border text-primary flex items-center justify-center overflow-hidden shrink-0">
                        <img
                          src={tenant.iconUrl}
                          alt={tenant.brandName}
                          className="w-full h-full object-contain p-1"
                        />
                      </div>
                    ) : null}
                    <img
                      src={tenant.logoUrl}
                      alt={tenant.brandName}
                      className={`${tenant.iconUrl ? "hidden lg:block" : "block"} max-h-10 w-auto max-w-[152px] object-contain object-left`}
                    />
                  </>
                ) : tenant?.iconUrl ? (
                  <>
                    <div className="w-10 h-10 rounded-xl bg-primary-tint border border-primary-border text-primary flex items-center justify-center overflow-hidden shrink-0">
                      <img
                        src={tenant.iconUrl}
                        alt={tenant.brandName}
                        className="w-full h-full object-contain p-1"
                      />
                    </div>
                    <span className="hidden lg:block font-bold text-sm truncate">
                      {tenant.brandName}
                    </span>
                  </>
                ) : (
                  <>
                    <div className="w-10 h-10 rounded-xl bg-primary-tint border border-primary-border text-primary flex items-center justify-center overflow-hidden shrink-0">
                      <Icon name="bolt" size={22} filled />
                    </div>
                    <span className="hidden lg:block font-bold text-sm truncate">
                      {tenant?.brandName ?? "TrainEngine"}
                    </span>
                  </>
                )}
              </div>
            )}
            <button
              type="button"
              onClick={toggleRail}
              title={railCollapsed ? "Expand menu" : "Minimize menu"}
              aria-label={railCollapsed ? "Expand menu" : "Minimize menu"}
              className="hidden lg:flex w-8 h-8 rounded-lg bg-surface-card hover:bg-surface-card-elevated border border-outline-subtle items-center justify-center text-on-surface-secondary hover:text-on-surface shrink-0 cursor-pointer"
            >
              <Icon name={railCollapsed ? "chevron_right" : "chevron_left"} size={18} />
            </button>
          </div>

          <nav aria-label="Client navigation" className="flex flex-col gap-1.5">
            {NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                data-tour={item.tourId}
                title={railCollapsed ? item.label : undefined}
                className={({ isActive }) =>
                  `h-11 rounded-xl flex items-center text-sm font-medium transition-colors ${
                    railCollapsed ? "justify-center px-0" : "gap-3 px-3"
                  } ${
                    isActive
                      ? "bg-primary-tint text-primary border border-primary-border"
                      : "text-on-surface-secondary hover:text-on-surface hover:bg-surface-card"
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <Icon name={item.icon} size={22} filled={isActive} />
                    {!railCollapsed && <span className="hidden lg:inline">{item.label}</span>}
                  </>
                )}
              </NavLink>
            ))}
          </nav>
        </div>

        <div className="flex flex-col gap-3">
          <button
            type="button"
            onClick={() => setClientTourOpen(true)}
            title="Start App Walkthrough"
            className={`h-9 rounded-xl bg-primary-tint/60 hover:bg-primary-tint border border-primary-border text-primary text-xs font-semibold flex items-center cursor-pointer transition-colors ${
              railCollapsed ? "justify-center px-0" : "justify-center lg:justify-start gap-2 px-2 lg:px-3"
            }`}
          >
            <Icon name="explore" size={17} />
            {!railCollapsed && <span className="hidden lg:inline">App Tour</span>}
          </button>

          <div className={`flex items-center ${railCollapsed ? "justify-center" : "gap-2.5 px-2"}`}>
            <UserAvatar
              avatarUrl={user?.avatarUrl}
              fullName={user?.fullName}
              sizeClass="w-9 h-9"
              textClass="text-xs"
            />
            {!railCollapsed && (
              <div className="hidden lg:block min-w-0">
                <div className="text-sm font-medium truncate">{user?.fullName}</div>
                <div className="text-xs text-on-surface-muted truncate">{user?.email}</div>
              </div>
            )}
          </div>
        </div>
      </aside>

      {/* iOS PWA Status Bar / Dynamic Island Safe-Area Scrim */}
      <div
        aria-hidden="true"
        className="md:hidden fixed top-0 left-0 right-0 h-safe-top bg-surface/95 backdrop-blur-md z-40 pointer-events-none"
      />

      {/* Main Content Canvas */}
      <div className="flex-1 min-w-0 max-w-full overflow-x-clip pt-safe pb-[calc(var(--safe-bottom)+8.75rem)] md:pb-10">
        <Outlet />
      </div>

      {/* Mobile Floating 5-Tab Glass Pill Navigation Bar with Labels */}
      <nav
        aria-label="Primary"
        className="md:hidden fixed bottom-[calc(var(--safe-bottom)+0.75rem)] left-0 right-0 z-30 px-3 sm:px-4 pointer-events-none"
      >
        <div className="max-w-[412px] mx-auto h-[66px] rounded-full bg-surface-pill-glass/85 backdrop-blur-[20px] border border-outline px-1.5 flex items-center justify-between pointer-events-auto shadow-[0_12px_32px_rgba(0,0,0,0.45)]">
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              data-tour={item.tourId}
              aria-label={item.label}
              className={({ isActive }) =>
                `flex-1 h-[54px] rounded-full flex flex-col items-center justify-center gap-0.5 transition-colors ${
                  isActive
                    ? "bg-surface-pill-active text-primary"
                    : "text-on-surface-secondary hover:text-on-surface"
                }`
              }
            >
              {({ isActive }) => (
                <>
                  {item.icon === "person" ? (
                    <UserAvatar
                      avatarUrl={user?.avatarUrl}
                      fullName={user?.fullName}
                      sizeClass="w-6 h-6"
                      textClass="text-[10px]"
                      className={isActive ? "ring-2 ring-primary" : "ring-1 ring-outline-strong"}
                    />
                  ) : (
                    <Icon name={item.icon} size={22} filled={isActive} />
                  )}
                  <span className={`text-[10px] leading-none font-semibold tracking-tight ${isActive ? "text-primary" : "text-on-surface-muted"}`}>
                    {item.label}
                  </span>
                </>
              )}
            </NavLink>
          ))}
        </div>
      </nav>

      <SpotlightTour
        open={clientTourOpen}
        subtitle={`${tenant?.brandName ?? "TrainEngine"} App Guide`}
        steps={CLIENT_WALKTHROUGH_STEPS}
        onClose={closeClientTour}
      />
    </div>
  );
}
