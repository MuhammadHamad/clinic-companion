import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  BarChart3,
  CalendarDays,
  ChevronsUpDown,
  FileText,
  Home,
  LogOut,
  Menu,
  Moon,
  Package,
  Search,
  Settings,
  UserCog,
  Users,
  Wallet,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useUserRole } from '@/hooks';
import type { AppRole } from '@/contexts/TenantContext';
import { useTenant } from '@/contexts/TenantContext';
import { Button } from '@/components/ui/button';
import { BrandMark } from '@/components/BrandMark';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Switch } from '@/components/ui/switch';
import { clinicUsersApi } from '@/lib/clinicUsersApi';
import { PatientSearch } from './PatientSearch';

interface NavItem {
  name: string;
  href: string;
  icon: React.ElementType;
  /** Same role rules as the routes in App.tsx (RoleRoute). */
  allowedRoles?: AppRole[];
}

interface NavSection {
  label?: string;
  items: NavItem[];
}

const usersUiEnabled = import.meta.env.VITE_ENABLE_USERS_UI === 'true';

// Grouped by what the front desk does: today's work first, then money, then running the clinic.
const sections: NavSection[] = [
  {
    items: [
      { name: 'Today', href: '/', icon: Home },
      { name: 'Schedule', href: '/appointments', icon: CalendarDays },
      { name: 'Patients', href: '/patients', icon: Users },
    ],
  },
  {
    label: 'Money',
    items: [
      { name: 'Billing', href: '/invoices', icon: FileText, allowedRoles: ['admin', 'receptionist'] },
      { name: 'Expenses', href: '/utilities', icon: Wallet, allowedRoles: ['admin'] },
    ],
  },
  {
    label: 'Clinic',
    items: [
      { name: 'Inventory', href: '/inventory', icon: Package, allowedRoles: ['admin'] },
      { name: 'Reports', href: '/reports', icon: BarChart3, allowedRoles: ['admin', 'dentist'] },
      ...(usersUiEnabled ? [{ name: 'Users', href: '/users', icon: UserCog, allowedRoles: ['admin'] } as NavItem] : []),
      { name: 'Settings', href: '/settings', icon: Settings, allowedRoles: ['admin'] },
    ],
  },
];

interface SidebarProps {
  onLogout: () => void;
  user?: { first_name: string; last_name: string; role: string } | null;
}

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent);

export function Sidebar({ onLogout, user }: SidebarProps) {
  const location = useLocation();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isDarkMode, setIsDarkMode] = useState<boolean>(() => document.documentElement.classList.contains('dark'));
  const { role, isSuperAdmin } = useUserRole();
  const { activeClinic } = useTenant();

  useEffect(() => {
    if (usersUiEnabled && role === 'admin') {
      void clinicUsersApi.prefetchList();
    }
  }, [role]);

  // Ctrl+K / Cmd+K opens the patient search from any screen.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsMenuOpen(false);
        setIsSearchOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // A new page closes the phone menu.
  useEffect(() => {
    setIsMenuOpen(false);
  }, [location.pathname]);

  if (isSuperAdmin) return null;

  const effectiveRole: AppRole | null = role === 'super_admin' ? 'admin' : role;
  const visibleSections = sections
    .map((section) => ({
      ...section,
      items: section.items.filter((item) => !item.allowedRoles || (effectiveRole != null && item.allowedRoles.includes(effectiveRole))),
    }))
    .filter((section) => section.items.length > 0);

  const isActive = (href: string) =>
    href === '/' ? location.pathname === '/' : location.pathname === href || location.pathname.startsWith(`${href}/`);

  const setDarkMode = (enabled: boolean) => {
    setIsDarkMode(enabled);
    document.documentElement.classList.toggle('dark', enabled);
    try {
      localStorage.setItem('color-mode', enabled ? 'dark' : 'light');
    } catch {
      // The choice simply is not remembered.
    }
  };

  const clinicName = activeClinic?.name || 'Endicode Clinic';
  const fullName = `${user?.first_name || 'User'} ${user?.last_name || ''}`.trim();
  const initials = `${user?.first_name?.[0] || 'U'}${user?.last_name?.[0] || ''}`.toUpperCase();
  const roleLabel = (role || user?.role || 'user').replace('_', ' ');

  const searchButton = (
    <button
      type="button"
      onClick={() => setIsSearchOpen(true)}
      className="flex w-full items-center gap-2 rounded-md border border-sidebar-border bg-background px-3 py-2 text-left text-sm text-muted-foreground transition-colors hover:border-[hsl(var(--border-hover))] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span className="flex-1 truncate">Find a patient</span>
      <kbd className="hidden rounded border border-border bg-muted px-1.5 font-sans text-[11px] text-muted-foreground lg:inline">
        {isMac ? '⌘K' : 'Ctrl K'}
      </kbd>
    </button>
  );

  const nav = (
    <nav aria-label="Main" className="space-y-4">
      {visibleSections.map((section, index) => (
        <div key={section.label ?? index}>
          {section.label && <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-sidebar-muted">{section.label}</p>}
          <ul className="space-y-0.5">
            {section.items.map((item) => {
              const active = isActive(item.href);
              return (
                <li key={item.href}>
                  <Link
                    to={item.href}
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      'flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      active ? 'bg-primary/10 text-primary' : 'text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-foreground',
                    )}
                  >
                    <item.icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    {item.name}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );

  const userMenu = (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="flex w-full items-center gap-3 rounded-md p-2 text-left transition-colors hover:bg-sidebar-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-sidebar-accent text-xs font-semibold text-sidebar-foreground">
            {initials}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium text-sidebar-foreground">{fullName}</span>
            <span className="block truncate text-xs capitalize text-sidebar-muted">{roleLabel}</span>
          </span>
          <ChevronsUpDown className="h-4 w-4 shrink-0 text-sidebar-muted" aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="start" className="w-56">
        <DropdownMenuLabel className="truncate font-normal text-muted-foreground">{clinicName}</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {/* A menu item that toggles; the menu stays open so the change can be seen. */}
        <DropdownMenuItem
          onSelect={(e) => {
            e.preventDefault();
            setDarkMode(!isDarkMode);
          }}
        >
          <Moon className="mr-2 h-4 w-4" aria-hidden="true" />
          <span className="flex-1">Dark theme</span>
          <Switch checked={isDarkMode} tabIndex={-1} aria-hidden="true" className="pointer-events-none scale-75" />
        </DropdownMenuItem>
        {effectiveRole === 'admin' && (
          <DropdownMenuItem asChild>
            <Link to="/settings">
              <Settings className="mr-2 h-4 w-4" aria-hidden="true" />
              Settings
            </Link>
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={onLogout} className="text-destructive focus:text-destructive">
          <LogOut className="mr-2 h-4 w-4" aria-hidden="true" />
          Log out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const brand = (
    <div className="flex min-w-0 items-center gap-3">
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-primary">
        <BrandMark className="h-4 w-4 text-primary-foreground" />
      </div>
      <p className="truncate font-display text-sm font-semibold leading-tight text-sidebar-foreground" title={clinicName}>
        {clinicName}
      </p>
    </div>
  );

  return (
    <>
      {/* Phones and tablets: a slim top bar with the menu and search. */}
      <div className="fixed inset-x-0 top-0 z-40 flex h-14 items-center gap-2 border-b border-border bg-background/95 px-3 backdrop-blur lg:hidden">
        <Button variant="ghost" size="icon" aria-label="Open menu" onClick={() => setIsMenuOpen(true)}>
          <Menu className="h-5 w-5" aria-hidden="true" />
        </Button>
        <div className="min-w-0 flex-1">{brand}</div>
        <Button variant="ghost" size="icon" aria-label="Find a patient" onClick={() => setIsSearchOpen(true)}>
          <Search className="h-5 w-5" aria-hidden="true" />
        </Button>
      </div>

      <Sheet open={isMenuOpen} onOpenChange={setIsMenuOpen}>
        <SheetContent side="left" className="flex w-72 flex-col gap-0 bg-sidebar p-0">
          <SheetTitle className="sr-only">Menu</SheetTitle>
          <SheetDescription className="sr-only">Pages of the clinic app</SheetDescription>
          <div className="flex h-14 items-center border-b border-sidebar-border px-4">{brand}</div>
          <div className="flex-1 overflow-y-auto px-3 py-4">{nav}</div>
          <div className="border-t border-sidebar-border p-3">{userMenu}</div>
        </SheetContent>
      </Sheet>

      {/* Desktop: the menu is always there. */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-sidebar-border bg-sidebar lg:flex">
        <div className="flex h-14 items-center border-b border-sidebar-border px-4">{brand}</div>
        <div className="px-3 pt-3">{searchButton}</div>
        <div className="flex-1 overflow-y-auto px-3 py-4">{nav}</div>
        <div className="border-t border-sidebar-border p-3">{userMenu}</div>
      </aside>

      <PatientSearch open={isSearchOpen} onOpenChange={setIsSearchOpen} />
    </>
  );
}
