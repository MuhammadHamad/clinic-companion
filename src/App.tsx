import { lazy, Suspense } from "react";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { AuthProvider } from "@/contexts/AuthContext";
import { TenantProvider } from "@/contexts/TenantContext";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { MainLayout } from "@/components/layout/MainLayout";
import { SuperAdminRoute } from "@/components/auth/SuperAdminRoute";
import { RoleRoute } from "@/components/auth/RoleRoute";
import { SaasLayout } from "@/components/layout/SaasLayout";
import { ErrorBoundary } from "@/components/ErrorBoundary";

// Pages (lazy-loaded for code splitting)
const Login = lazy(() => import("./pages/Login"));
const ResetPassword = lazy(() => import("./pages/ResetPassword"));
const Home = lazy(() => import("./pages/Home"));
const Patients = lazy(() => import("./pages/Patients"));
const PatientDetail = lazy(() => import("./pages/PatientDetail"));
const Appointments = lazy(() => import("./pages/Appointments"));
const Invoices = lazy(() => import("./pages/Invoices"));
const Inventory = lazy(() => import("./pages/Inventory"));
const Suppliers = lazy(() => import("./pages/Suppliers"));
const SupplierDetail = lazy(() => import("./pages/SupplierDetail"));
const Utilities = lazy(() => import("./pages/Utilities"));
const Reports = lazy(() => import("./pages/Reports"));
const Settings = lazy(() => import("./pages/Settings"));
const Users = lazy(() => import("./pages/Users"));
const NotFound = lazy(() => import("./pages/NotFound"));
const PendingApproval = lazy(() => import("./pages/PendingApproval"));
const ClinicDisabled = lazy(() => import("./pages/ClinicDisabled"));

// SaaS pages
const SaasOverview = lazy(() => import("./pages/saas/SaasOverview"));
const SaasClinics = lazy(() => import("./pages/saas/SaasClinics"));
const SaasUsers = lazy(() => import("./pages/saas/SaasUsers"));
const SaasClinicRequests = lazy(() => import("./pages/saas/SaasClinicRequests"));
const SaasClinicInsights = lazy(() => import("./pages/saas/SaasClinicInsights"));
const SaasSettings = lazy(() => import("./pages/saas/SaasSettings"));

const usersUiEnabled = import.meta.env.VITE_ENABLE_USERS_UI === 'true';

const RouteFallback = () => (
  <div className="min-h-screen flex items-center justify-center bg-background">
    <div className="flex flex-col items-center gap-4">
      <div className="h-10 w-10 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      <p className="text-muted-foreground">Loading…</p>
    </div>
  </div>
);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
      refetchOnMount: false,
      staleTime: 60_000,
      gcTime: 10 * 60_000,
    },
  },
});

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <AuthProvider>
        <TenantProvider>
          <Toaster />
          <Sonner />
          <BrowserRouter>
            <ErrorBoundary>
            <Suspense fallback={<RouteFallback />}>
              <Routes>
                {/* Public Routes */}
                <Route path="/login" element={<Login />} />
                <Route path="/reset-password" element={<ResetPassword />} />
                <Route path="/pending-approval" element={<PendingApproval />} />
                <Route
                  path="/clinic-disabled"
                  element={
                    <ProtectedRoute>
                      <ClinicDisabled />
                    </ProtectedRoute>
                  }
                />
                
                {/* Protected Routes */}
                <Route
                  element={
                    <ProtectedRoute>
                      <MainLayout />
                    </ProtectedRoute>
                  }
                >
                  <Route path="/" element={<Home />} />
                  <Route path="/patients" element={<Patients />} />
                  <Route path="/patients/:patientId" element={<PatientDetail />} />
                  <Route path="/appointments" element={<Appointments />} />
                  {/* Same role rules as the sidebar and useUserRole (canManageInvoices, canViewReports, canAccessSettings). */}
                  <Route path="/invoices" element={<RoleRoute allow={['admin', 'receptionist', 'dentist']}><Invoices /></RoleRoute>} />
                  <Route path="/inventory" element={<RoleRoute allow={['admin']}><Inventory /></RoleRoute>} />
                  <Route path="/suppliers" element={<RoleRoute allow={['admin']}><Suppliers /></RoleRoute>} />
                  <Route path="/suppliers/:supplierId" element={<RoleRoute allow={['admin']}><SupplierDetail /></RoleRoute>} />
                  <Route path="/utilities" element={<RoleRoute allow={['admin']}><Utilities /></RoleRoute>} />
                  <Route path="/reports" element={<RoleRoute allow={['admin', 'dentist']}><Reports /></RoleRoute>} />
                  {usersUiEnabled && <Route path="/users" element={<RoleRoute allow={['admin']}><Users /></RoleRoute>} />}
                  <Route path="/settings" element={<RoleRoute allow={['admin']}><Settings /></RoleRoute>} />
                </Route>

                <Route
                  path="/saas"
                  element={
                    <ProtectedRoute>
                      <SuperAdminRoute>
                        <SaasLayout />
                      </SuperAdminRoute>
                    </ProtectedRoute>
                  }
                >
                  <Route index element={<SaasOverview />} />
                  <Route path="requests" element={<SaasClinicRequests />} />
                  <Route path="clinics" element={<SaasClinics />} />
                  <Route path="clinics/:clinicId" element={<SaasClinicInsights />} />
                  <Route path="users" element={<SaasUsers />} />
                  <Route path="settings" element={<SaasSettings />} />
                </Route>

                {/* Fallback */}
                <Route path="*" element={<NotFound />} />
              </Routes>
            </Suspense>
            </ErrorBoundary>
          </BrowserRouter>
        </TenantProvider>
      </AuthProvider>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
