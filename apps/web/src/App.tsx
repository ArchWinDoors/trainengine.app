import type { UserRole } from "@trainengine/shared";
import React from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AdminLayout } from "./admin/AdminLayout";
import { TrainerBrandingPage } from "./admin/TrainerBrandingPage";
import { TrainerCheckInsPage } from "./admin/TrainerCheckInsPage";
import { TrainerClient360Page } from "./admin/TrainerClient360Page";
import { TrainerClientsPage } from "./admin/TrainerClientsPage";
import { TrainerExerciseLibraryPage } from "./admin/TrainerExerciseLibraryPage";
import { TrainerOverviewPage } from "./admin/TrainerOverviewPage";
import { TrainerSchemasPage } from "./admin/TrainerSchemasPage";
import { ClientCheckInPage } from "./client/ClientCheckInPage";
import { ClientHabitsPage } from "./client/ClientHabitsPage";
import { ClientHomePage } from "./client/ClientHomePage";
import { ClientLayout } from "./client/ClientLayout";
import { ClientNutritionPage } from "./client/ClientNutritionPage";
import { ClientProfilePage } from "./client/ClientProfilePage";
import { ClientWorkoutsPage } from "./client/ClientWorkoutsPage";
import { NotFoundPage } from "./components/NotFoundPage";
import { useApp } from "./context/AppContext";
import { isNativeApp } from "./lib/native";
import { LandingPage } from "./pages/LandingPage";
import { LoginPage } from "./pages/LoginPage";
import { OnboardingFormPage } from "./pages/OnboardingFormPage";
import { PrivacyPolicyPage } from "./pages/PrivacyPolicyPage";
import { ResetPasswordPage } from "./pages/ResetPasswordPage";
import { TermsOfServicePage } from "./pages/TermsOfServicePage";
import { TrainerLandingPage } from "./pages/TrainerLandingPage";
import { PlatformDashboardPage } from "./platform/PlatformDashboardPage";

function RequireRole({
  roles,
  children,
}: {
  roles: UserRole[];
  children: React.ReactNode;
}) {
  const { user, loading } = useApp();
  if (loading) {
    return (
      <div className="min-h-dvh bg-surface flex items-center justify-center text-sm text-on-surface-muted">
        Loading…
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  if (!roles.includes(user.role)) return <RoleHomeRedirect />;
  return <>{children}</>;
}

function RoleHomeRedirect() {
  const { user, tenant, loading } = useApp();
  if (loading) {
    return (
      <div className="min-h-dvh bg-surface flex items-center justify-center text-sm text-on-surface-muted">
        Loading…
      </div>
    );
  }
  if (!user) {
    // Native iOS/Android app always opens straight into the Studio Finder / Branded Sign-In
    if (isNativeApp()) return <Navigate to="/login" replace />;
    // Platform root domain (trainengine.app) shows the platform landing page;
    // trainer portals with landingEnabled show their personalised studio landing page,
    // otherwise open directly into their white-label login.
    if (tenant?.mode === "platform") return <LandingPage />;
    if (tenant?.mode === "trainer" && tenant.landingEnabled) return <TrainerLandingPage />;
    return <Navigate to="/login" replace />;
  }
  if (user.role === "platform_admin") return <Navigate to="/platform" replace />;
  if (user.role === "trainer") return <Navigate to="/admin" replace />;
  return <Navigate to="/app" replace />;
}

export function App() {
  const { user, maintenance } = useApp();

  return (
    <BrowserRouter>
      {maintenance?.enabled && user?.role === "platform_admin" && (
        <div className="bg-warning/20 border-b border-warning/40 text-warning text-xs font-semibold text-center py-2 px-4">
          MAINTENANCE MODE ACTIVE — Public visitors are seeing HTTP 503. You have bypass access as Platform Admin.
        </div>
      )}

      <Routes>
        <Route path="/" element={<RoleHomeRedirect />} />
        <Route path="/welcome" element={<TrainerLandingPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/invite/:token" element={<LoginPage />} />
        <Route path="/onboarding/:token" element={<OnboardingFormPage />} />
        <Route path="/reset-password/:token" element={<ResetPasswordPage />} />
        <Route path="/privacy" element={<PrivacyPolicyPage />} />
        <Route path="/privacy-policy" element={<Navigate to="/privacy" replace />} />
        <Route path="/terms" element={<TermsOfServicePage />} />
        <Route path="/terms-of-service" element={<Navigate to="/terms" replace />} />

        {/* Platform Super-Admin Console (trainengine.app) */}
        <Route
          path="/platform"
          element={
            <RequireRole roles={["platform_admin"]}>
              <PlatformDashboardPage />
            </RequireRole>
          }
        />

        {/* Client White-Label Mobile-First App */}
        <Route
          path="/app"
          element={
            <RequireRole roles={["client"]}>
              <ClientLayout />
            </RequireRole>
          }
        >
          <Route index element={<ClientHomePage />} />
          <Route path="workouts" element={<ClientWorkoutsPage />} />
          <Route path="habits" element={<ClientHabitsPage />} />
          <Route path="nutrition" element={<ClientNutritionPage />} />
          <Route path="profile" element={<ClientProfilePage />} />
          <Route path="check-in" element={<ClientCheckInPage />} />
        </Route>

        {/* Trainer Admin Dashboard */}
        <Route
          path="/admin"
          element={
            <RequireRole roles={["trainer"]}>
              <AdminLayout />
            </RequireRole>
          }
        >
          <Route index element={<TrainerOverviewPage />} />
          <Route path="clients" element={<TrainerClientsPage />} />
          <Route path="clients/:clientId" element={<TrainerClient360Page />} />
          <Route path="schemas" element={<TrainerSchemasPage />} />
          <Route path="checkins" element={<TrainerCheckInsPage />} />
          <Route path="exercises" element={<TrainerExerciseLibraryPage />} />
          <Route path="branding" element={<TrainerBrandingPage />} />
        </Route>

        {/* Branded 404 Off-Program Page */}
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </BrowserRouter>
  );
}
