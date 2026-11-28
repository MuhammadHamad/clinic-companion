import { Suspense, useEffect } from 'react';
import { Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { clearPageCache } from '@/lib/pageCache';
import { PageLoading } from './PageLoading';
import { SaasSidebar } from './SaasSidebar';

export function SaasLayout() {
  const navigate = useNavigate();
  const { user, logout } = useAuth();

  // Fetch the other platform pages' code while idle, so switching pages does not wait for a download.
  useEffect(() => {
    const prefetch = () => {
      void import('@/pages/saas/SaasOverview');
      void import('@/pages/saas/SaasClinicRequests');
      void import('@/pages/saas/SaasClinics');
      void import('@/pages/saas/SaasClinicInsights');
      void import('@/pages/saas/SaasUsers');
      void import('@/pages/saas/SaasSettings');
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

  const userInfo = user
    ? {
        first_name: user.user_metadata?.first_name || user.email?.split('@')[0] || 'User',
        last_name: user.user_metadata?.last_name || '',
        role: user.user_metadata?.role || 'super_admin',
      }
    : null;

  return (
    <div className="min-h-screen overflow-x-hidden bg-background">
      <SaasSidebar onLogout={handleLogout} user={userInfo} />
      <main className="lg:pl-60">
        <div className="min-h-screen pt-14 lg:pt-0">
          <Suspense fallback={<PageLoading />}>
            <Outlet />
          </Suspense>
        </div>
      </main>
    </div>
  );
}
