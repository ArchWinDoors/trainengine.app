import React from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { Icon } from "../components/Icon";
import { useApp } from "../context/AppContext";

const ADMIN_NAV = [
  { to: "/admin", end: true, icon: "dashboard", label: "Overview" },
  { to: "/admin/clients", icon: "group", label: "Clients" },
  { to: "/admin/schemas", icon: "assignment", label: "Workout Plans" },
  { to: "/admin/checkins", icon: "fact_check", label: "Check-Ins" },
  { to: "/admin/exercises", icon: "fitness_center", label: "Exercise Library" },
  { to: "/admin/branding", icon: "palette", label: "Brand & Domain" },
];

export function AdminLayout() {
  const { tenant, user, logout } = useApp();
  const navigate = useNavigate();

  return (
    <div className="min-h-dvh bg-surface text-on-surface flex">
      {/* Desktop Fixed 260px Sidebar */}
      <aside className="hidden lg:flex flex-col w-[260px] shrink-0 bg-[#151517] border-r border-outline-subtle sticky top-0 h-dvh justify-between p-4">
        <div className="flex flex-col gap-6">
          <div className="flex items-center gap-3 px-2 pt-1">
            {tenant?.iconUrl ? (
              <>
                <div className="w-10 h-10 rounded-xl bg-primary-tint border border-primary-border text-primary flex items-center justify-center overflow-hidden shrink-0">
                  <img
                    src={tenant.iconUrl}
                    alt={tenant.brandName}
                    className="w-full h-full object-contain p-1"
                  />
                </div>
                <div className="min-w-0">
                  <div className="font-bold text-base truncate">{tenant.brandName}</div>
                  <div className="text-[11px] font-mono text-on-surface-muted truncate">
                    {tenant.hostname}
                  </div>
                </div>
              </>
            ) : tenant?.logoUrl ? (
              <div className="flex flex-col gap-1 min-w-0">
                <img
                  src={tenant.logoUrl}
                  alt={tenant.brandName}
                  className="max-h-12 w-auto max-w-[200px] object-contain object-left"
                />
                <div className="text-[11px] font-mono text-on-surface-muted truncate">
                  {tenant.hostname}
                </div>
              </div>
            ) : (
              <>
                <div className="w-10 h-10 rounded-xl bg-primary-tint border border-primary-border text-primary flex items-center justify-center overflow-hidden shrink-0">
                  <Icon name="bolt" size={22} filled />
                </div>
                <div className="min-w-0">
                  <div className="font-bold text-base truncate">{tenant?.brandName ?? "Studio"}</div>
                  <div className="text-[11px] font-mono text-on-surface-muted truncate">
                    {tenant?.hostname}
                  </div>
                </div>
              </>
            )}
          </div>

          <nav aria-label="Trainer Admin" className="flex flex-col gap-1">
            {ADMIN_NAV.map((item) => (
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
                    <Icon name={item.icon} size={20} filled={isActive} />
                    <span>{item.label}</span>
                  </>
                )}
              </NavLink>
            ))}
          </nav>
        </div>

        <div className="border-t border-outline-subtle pt-4 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2 px-1">
            <div className="min-w-0">
              <div className="text-sm font-semibold truncate">{user?.fullName}</div>
              <div className="text-xs text-on-surface-muted truncate">{user?.email}</div>
            </div>
            <button
              type="button"
              onClick={async () => {
                await logout();
                navigate("/login", { replace: true });
              }}
              aria-label="Sign out"
              className="w-9 h-9 rounded-full bg-surface-card hover:bg-destructive-tint hover:text-destructive flex items-center justify-center text-on-surface-secondary transition-colors cursor-pointer"
            >
              <Icon name="logout" size={18} />
            </button>
          </div>
          <div className="px-2 text-[11px] text-on-surface-muted flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-primary" />
            <span>Powered by TrainEngine</span>
          </div>
        </div>
      </aside>

      {/* Main Fluid Workspace */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Mobile/Tablet Top Bar */}
        <header className="lg:hidden sticky top-0 z-20 bg-[#151517]/95 backdrop-blur border-b border-outline-subtle px-4 py-3 flex items-center justify-between gap-2 overflow-x-auto">
          <span className="font-bold text-sm shrink-0">{tenant?.brandName}</span>
          <div className="flex items-center gap-1">
            {ADMIN_NAV.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap ${
                    isActive ? "bg-primary text-on-primary" : "text-on-surface-secondary"
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </div>
        </header>

        <main className="w-full max-w-[1360px] mx-auto px-4 lg:px-8 py-6 flex-1">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
