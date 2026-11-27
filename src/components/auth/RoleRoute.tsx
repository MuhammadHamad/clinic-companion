import { Navigate } from 'react-router-dom';
import { useUserRole } from '@/hooks';
import type { AppRole } from '@/contexts/TenantContext';

interface RoleRouteProps {
  allow: AppRole[];
  children: React.ReactNode;
}

// Pages the sidebar hides from a role are also closed to that role by URL.
export function RoleRoute({ allow, children }: RoleRouteProps) {
  const { role, isLoading } = useUserRole();

  if (isLoading) return null;

  // For role-gated clinic pages, treat super_admin like admin (same as the sidebar).
  const effectiveRole: AppRole | null = role === 'super_admin' ? 'admin' : role;

  if (!effectiveRole || !allow.includes(effectiveRole)) {
    return <Navigate to="/" replace />;
  }

  return <>{children}</>;
}
