import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Building2, ChevronsUpDown, Inbox, LayoutDashboard, LogOut, Menu, Moon, Settings, Users } from 'lucide-react';
import { cn } from '@/lib/utils';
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

interface NavItem {
  name: string;
  href: string;
  icon: React.ElementType;
}

interface NavSection {
  label?: string;
  items: NavItem[];
}

// The same frame as the clinic app, so moving between the two feels like one product.
const sections: NavSection[] = [
  {
    items: [
      { name: 'Overview', href: '/saas', icon: LayoutDashboard },
      { name: 'Requests', href: '/saas/requests', icon: Inbox },
    ],
  },
  {
    label: 'Platform',
    items: [
      { name: 'Clinics', href: '/saas/clinics', icon: Building2 },
      { name: 'Users', href: '/saas/users', icon: Users },
      { name: 'Settings', href: '/saas/settings', icon: Settings },
    ],
  },
];

interface SaasSidebarProps {
  onLogout: () => void;
  user?: { first_name: string; last_name: string; role: string } | null;
}

export function SaasSidebar({ onLogout, user }: SaasSidebarProps) {
  const location = useLocation();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isDarkMode, setIsDarkMode] = useState<boolean>(() => document.documentElement.classList.contains('dark'));

  // A new page closes the phone menu.
  useEffect(() => {
    setIsMenuOpen(false);
  }, [location.pathname]);

  const isActive = (href: string) =>
    href === '/saas' ? location.pathname === '/saas' : location.pathname === href || location.pathname.startsWith(`${href}/`);

  const setDarkMode = (enabled: boolean) => {
    setIsDarkMode(enabled);
    document.documentElement.classList.toggle('dark', enabled);
    try {
      localStorage.setItem('color-mode', enabled ? 'dark' : 'light');
    } catch {
      // The choice simply is not remembered.
    }
  };

  const fullName = `${user?.first_name || 'Platform'} ${user?.last_name || 'admin'}`.trim();
  const initials = `${user?.first_name?.[0] || 'P'}${user?.last_name?.[0] || ''}`.toUpperCase();

  const nav = (
    <nav aria-label="Platform" className="space-y-4">
      {sections.map((section, index) => (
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
            <span className="block truncate text-xs text-sidebar-muted">Platform admin</span>
          </span>
          <ChevronsUpDown className="h-4 w-4 shrink-0 text-sidebar-muted" aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="start" className="w-56">
        <DropdownMenuLabel className="truncate font-normal text-muted-foreground">Endicode Clinic platform</DropdownMenuLabel>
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
      <div className="min-w-0">
        <p className="truncate font-display text-sm font-semibold leading-tight text-sidebar-foreground">Endicode Clinic</p>
        <p className="truncate text-xs leading-tight text-sidebar-muted">Platform</p>
      </div>
    </div>
  );

  return (
    <>
      {/* Phones and tablets: a slim top bar with the menu. */}
      <div className="fixed inset-x-0 top-0 z-40 flex h-14 items-center gap-2 border-b border-border bg-background/95 px-3 backdrop-blur lg:hidden">
        <Button variant="ghost" size="icon" aria-label="Open menu" onClick={() => setIsMenuOpen(true)}>
          <Menu className="h-5 w-5" aria-hidden="true" />
        </Button>
        <div className="min-w-0 flex-1">{brand}</div>
      </div>

      <Sheet open={isMenuOpen} onOpenChange={setIsMenuOpen}>
        <SheetContent side="left" className="flex w-72 flex-col gap-0 bg-sidebar p-0">
          <SheetTitle className="sr-only">Menu</SheetTitle>
          <SheetDescription className="sr-only">Pages of the platform admin</SheetDescription>
          <div className="flex h-14 items-center border-b border-sidebar-border px-4">{brand}</div>
          <div className="flex-1 overflow-y-auto px-3 py-4">{nav}</div>
          <div className="border-t border-sidebar-border p-3">{userMenu}</div>
        </SheetContent>
      </Sheet>

      {/* Desktop: the menu is always there. */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-sidebar-border bg-sidebar lg:flex">
        <div className="flex h-14 items-center border-b border-sidebar-border px-4">{brand}</div>
        <div className="flex-1 overflow-y-auto px-3 py-4">{nav}</div>
        <div className="border-t border-sidebar-border p-3">{userMenu}</div>
      </aside>
    </>
  );
}
