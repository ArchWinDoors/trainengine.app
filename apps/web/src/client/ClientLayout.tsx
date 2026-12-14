import React from "react";
import { NavLink, Outlet } from "react-router-dom";
import { Icon } from "../components/Icon";
import { useApp } from "../context/AppContext";

const NAV_ITEMS = [
  { to: "/app", end: true, icon: "home", label: "Home" },
  { to: "/app/workouts", icon: "fitness_center", label: "Workouts" },
  { to: "/app/habits", icon: "spa", label: "Habits" },
  { to: "/app/nutrition", icon: "nutrition", label: "Nutrition" },
  { to: "/app/profile", icon: "person", label: "Profile" },
];

export function ClientLayout() {
  const { user, tenant } = useApp();
  const initials = (user?.fullName || "U")
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="min-h-dvh bg-surface text-on-surface flex">
      {/* Desktop Left Navigation Rail */}
      <aside className="hidden md:flex flex-col w-20 lg:w-56 shrink-0 border-r border-outline-subtle bg-[#151517] px-3 py-5 sticky top-0 h-dvh justify-between">
        <div className="flex flex-col gap-6">
          <div className="flex items-center gap-3 px-2">
            {(tenant?.iconUrl || tenant?.logoUrl) ? (
              tenant?.iconUrl ? (
                <>
                  <div className="w-10 h-10 rounded-xl bg-primary-tint border border-primary-border text-primary flex items-center justify-center overflow-hidden shrink-0">
                    <img
                      src={tenant.iconUrl}
                      alt={tenant.brandName}
                      className="w-full h-full object-contain p-1"
                    />
                  </div>
                  <span className="hidden lg:block font-bold text-base truncate">
                    {tenant.brandName}
                  </span>
                </>
              ) : (
                <img
                  src={tenant.logoUrl!}
                  alt={tenant.brandName}
                  className="max-h-10 w-auto max-w-[160px] object-contain object-left"
                />
              )
            ) : (
              <>
                <div className="w-10 h-10 rounded-xl bg-primary-tint border border-primary-border text-primary flex items-center justify-center overflow-hidden shrink-0">
                  <Icon name="bolt" size={22} filled />
                </div>
                <span className="hidden lg:block font-bold text-base truncate">
                  {tenant?.brandName ?? "TrainEngine"}
                </span>
              </>
            )}
          </div>

          <nav aria-label="Client navigation" className="flex flex-col gap-1.5">
            {NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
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
                    <Icon name={item.icon} size={22} filled={isActive} />
                    <span className="hidden lg:inline">{item.label}</span>
                  </>
                )}
              </NavLink>
            ))}
          </nav>
        </div>

        <div className="flex items-center gap-2.5 px-2">
          <div className="w-9 h-9 rounded-full bg-surface-card-elevated border border-outline-strong flex items-center justify-center text-xs font-bold text-primary shrink-0">
            {initials}
          </div>
          <div className="hidden lg:block min-w-0">
            <div className="text-sm font-medium truncate">{user?.fullName}</div>
            <div className="text-xs text-on-surface-muted truncate">{user?.email}</div>
          </div>
        </div>
      </aside>

      {/* Main Content Canvas */}
      <div className="flex-1 min-w-0 pb-28 md:pb-10">
        <Outlet />
      </div>

      {/* Mobile Floating 5-Tab Glass Pill Navigation Bar */}
      <nav
        aria-label="Primary"
        className="md:hidden fixed bottom-3 left-0 right-0 z-30 px-4 pointer-events-none"
      >
        <div className="max-w-[398px] mx-auto h-16 rounded-full bg-surface-pill-glass/80 backdrop-blur-[20px] border border-outline px-2 flex items-center justify-between pointer-events-auto shadow-[0_12px_32px_rgba(0,0,0,0.45)]">
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              aria-label={item.label}
              className={({ isActive }) =>
                `flex-1 h-[52px] rounded-full flex items-center justify-center transition-colors ${
                  isActive
                    ? "bg-surface-pill-active text-primary"
                    : "text-on-surface-secondary hover:text-on-surface"
                }`
              }
            >
              {({ isActive }) =>
                item.icon === "person" ? (
                  <span
                    className={`w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-bold border ${
                      isActive
                        ? "border-primary bg-primary-tint text-primary"
                        : "border-outline-strong bg-surface-card-elevated text-on-surface"
                    }`}
                  >
                    {initials}
                  </span>
                ) : (
                  <Icon name={item.icon} size={24} filled={isActive} />
                )
              }
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
}
