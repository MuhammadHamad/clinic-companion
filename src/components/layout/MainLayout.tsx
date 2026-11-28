import { Suspense, useEffect } from 'react';
import { Navigate, Outlet, useNavigate } from 'react-router-dom';
import { clearPageCache } from '@/lib/pageCache';
import { Sidebar } from '@/components/layout/Sidebar';
import { QuickActionsProvider } from '@/components/quick-actions/QuickActions';
import { useAuth } from '@/contexts/AuthContext';
import { useUserRole } from '@/hooks';

export function MainLayout() {
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const { isSuperAdmin, isLoading: isRoleLoading } = useUserRole();

  // Fetch every page's code while the clinic is idle, so the first visit to a page does not wait for a download.
  useEffect(() => {
    const prefetch = () => {
      void import('@/pages/Home');
      void import('@/pages/Appointments');
      void import('@/pages/Patients');
      void import('@/pages/PatientDetail');
      void import('@/pages/Invoices');
      void import('@/pages/Utilities');
      void import('@/pages/Inventory');
      void import('@/pages/Reports');
      void import('@/pages/Settings');
    };
    const w = window as Window & { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void };
    if (w.requestIdleCallback) {
      const id = w.requestIdleCallback(prefetch, { timeout: 3000 });
      return () => w.cancelIdleCallback?.(id);
    }
    const timer = window.setTimeout(prefetch, 1500);
    return () => window.clearTimeout(timer);
  }, []);

  const handleLogout = async () => {
    clearPageCache();
    await logout();
    navigate('/login');
  };

  // Extract user info from Supabase user metadata
  const userInfo = user ? {
    first_name: user.user_metadata?.first_name || user.email?.split('@')[0] || 'User',
    last_name: user.user_metadata?.last_name || '',
    role: user.user_metadata?.role || 'user',
  } : null;

  if (isRoleLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-4">
          <div className="h-10 w-10 animate-spin rounded-full border-4 border-primary border-t-transparent" />
          <p className="text-muted-foreground">Loading...</p>
        </div>
      </div>
    );
  }

  if (isSuperAdmin) {
    return <Navigate to="/saas" replace />;
  }

  return (
    <QuickActionsProvider>
    <div className="min-h-screen bg-background">
      <Sidebar 
        onLogout={handleLogout} 
        user={userInfo} 
      />
      <main className="lg:pl-60">
        <div className="min-h-screen pt-14 lg:pt-0">
          {/* Only the page area waits while a page's code downloads; the menu stays. */}
          <Suspense fallback={<PageLoading />}>
            <Outlet />
          </Suspense>
        </div>
      </main>
    </div>
    </QuickActionsProvider>
  );
}

function PageLoading() {
  return (
    <div className="space-y-4 p-4 sm:p-6" aria-busy="true" aria-label="Loading">
      <div className="h-7 w-48 animate-pulse rounded-md bg-muted" />
      <div className="h-64 animate-pulse rounded-xl bg-muted/60" />
    </div>
  );
}
