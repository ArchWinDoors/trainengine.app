import React from "react";
import { Link } from "react-router-dom";
import { useApp } from "../context/AppContext";
import { Icon } from "./Icon";

export function NotFoundPage() {
  const { tenant } = useApp();
  const brandName = tenant?.brandName ?? "TrainEngine";
  const hostname = tenant?.hostname ?? window.location.host;

  return (
    <div className="min-h-dvh w-full max-w-full overflow-x-clip bg-surface text-on-surface pt-safe pb-safe flex flex-col">
      <header className="w-full max-w-4xl mx-auto px-4 sm:px-6 py-4 border-b border-outline-subtle flex items-center justify-between gap-3">
        <Link to="/" className="flex items-center gap-2.5 sm:gap-3 font-bold text-sm sm:text-base min-w-0">
          <span className="w-9 h-9 rounded-xl bg-primary-tint border border-primary-border text-primary flex items-center justify-center shrink-0">
            <Icon name="fitness_center" size={20} filled />
          </span>
          <span className="truncate">{brandName}</span>
        </Link>
        <Link
          to="/"
          className="h-9 px-3.5 sm:px-4 rounded-full bg-primary hover:bg-primary-hover text-on-primary text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors shrink-0"
        >
          <Icon name="home" size={16} />
          <span>Back to Hub</span>
        </Link>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-10">
        <section className="w-full max-w-xl bg-surface-card border border-outline-subtle rounded-3xl p-8 text-center flex flex-col gap-4">
          <div className="flex justify-center">
            <span className="px-3 py-1 rounded-full font-mono text-xs font-semibold bg-destructive-tint text-destructive border border-destructive/30">
              ERR 404 • OFF PROGRAM
            </span>
          </div>
          <h1 className="text-3xl font-bold tracking-tight">Page Not Found</h1>
          <p className="text-sm text-on-surface-secondary leading-relaxed">
            The workout, check-in, or page you requested doesn&apos;t exist on this studio floor or may have been moved.
          </p>

          <div className="bg-[#141416] border border-outline-subtle rounded-2xl p-4 text-left font-mono text-xs leading-relaxed">
            <div className="text-on-surface-muted">$ route_check --target {hostname}</div>
            <div>
              &gt; STATUS: <span className="text-destructive">404_NOT_FOUND</span>
            </div>
            <div className="text-on-surface-secondary">
              &gt; SUGGESTION: Return to your training hub or sign in to continue.
            </div>
          </div>

          <div className="pt-2 flex justify-center">
            <Link
              to="/"
              className="h-12 px-6 rounded-full bg-primary hover:bg-primary-hover text-on-primary text-sm font-semibold inline-flex items-center gap-2 transition-colors"
            >
              <Icon name="grid_view" size={18} />
              <span>Return to Dashboard</span>
            </Link>
          </div>
        </section>
      </main>

      <footer className="w-full max-w-4xl mx-auto px-6 py-4 border-t border-outline-subtle text-center text-xs text-on-surface-muted">
        {brandName} • Powered by TrainEngine
      </footer>
    </div>
  );
}
