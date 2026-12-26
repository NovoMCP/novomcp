'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  FlaskConical,
  History,
  Plug,
  Settings,
  LogOut,
  Sun,
  Moon,
  LucideIcon,
} from 'lucide-react';
import { useAuth } from '@/core/auth/provider';
import { useTheme } from '@/core/providers/ThemeProvider';
import Logo from '@/ui/components/Logo';
import { buttonVariants } from '@/ui/components/Button';

interface NavItem {
  name: string;
  href: string;
  icon: LucideIcon;
  adminOnly?: boolean;
  // Served by a different service (the Studio SPA at /studio), so it needs a
  // full-page navigation rather than Next client-side routing.
  external?: boolean;
  // Hidden in OSS single-user mode (NEXT_PUBLIC_REQUIRE_AUTH != 'true').
  // These items either require the managed backend (billing/team/keys tied to a
  // hosted account) or point at a separate service the OSS user isn't
  // running (Workbench = NovoWorkbench cloud SPA, ships as its own repo).
  hostedOnly?: boolean;
}

// OSS single-user mode is the default . Hosted deploys opt
// in with NEXT_PUBLIC_REQUIRE_AUTH=true.
const REQUIRE_AUTH = process.env.NEXT_PUBLIC_REQUIRE_AUTH === 'true';

const NAV_ITEMS: NavItem[] = [
  { name: 'Dashboard', href: '/dashboard', icon: LayoutDashboard },
  { name: 'Profile', href: '/profile', icon: FlaskConical },
  { name: 'Activity', href: '/activity', icon: History },
  { name: 'Connections', href: '/connections', icon: Plug },
  { name: 'Settings', href: '/settings', icon: Settings },
];

interface SidebarProps {
  onNavigate?: () => void;
}

export default function Sidebar({ onNavigate }: SidebarProps) {
  const pathname = usePathname();
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();

  const isAdmin = user?.roles?.includes('admin');

  const visibleItems = NAV_ITEMS.filter(
    (item) => (!item.adminOnly || isAdmin) && (REQUIRE_AUTH || !item.hostedOnly)
  );

  const allUserItems = visibleItems.filter((item) => !item.adminOnly);
  const adminItems = visibleItems.filter((item) => item.adminOnly);

  const renderNavLink = (item: NavItem) => {
    const isActive = pathname === item.href || pathname.startsWith(`${item.href}/`);
    const Icon = item.icon;
    const className = `flex min-h-10 items-center gap-3 px-3 rounded-sm text-sm font-medium transition-colors pointer-coarse:min-h-11 ${
      isActive ? 'bg-forest-700 text-ink' : 'text-ink-muted hover:text-ink'
    }`;
    const icon = <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden />;

    // The Studio SPA is a separate service → full-page navigation via a plain
    // anchor, not Next client-side routing.
    if (item.external) {
      return (
        <a key={item.name} href={item.href} onClick={onNavigate} className={className} aria-current={isActive ? 'page' : undefined}>
          {icon}
          <span>{item.name}</span>
        </a>
      );
    }

    return (
      <Link key={item.name} href={item.href} onClick={onNavigate} className={className} aria-current={isActive ? 'page' : undefined}>
        {icon}
        <span>{item.name}</span>
      </Link>
    );
  };

  return (
    <div className="dark flex h-full flex-col border-r border-border bg-forest-900 text-ink" style={{ width: 'var(--sidebar-width)' }}>
      <div className="flex items-center justify-between py-5 pl-5 pr-3">
        <Link href="/dashboard" onClick={onNavigate} className="rounded-sm">
          <Logo className="h-6" />
        </Link>
        <button
          onClick={toggleTheme}
          className="grid h-9 w-9 place-items-center rounded-sm text-ink-subtle hover:text-ink transition-colors"
          aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
        >
          {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto px-2 py-2" aria-label="Dashboard">
        <div className="space-y-0.5">{allUserItems.map(renderNavLink)}</div>

        {adminItems.length > 0 && (
          <>
            <div className="mx-3 my-3 border-t border-border" />
            <p className="px-3 mb-2 text-xs text-ink-subtle">
              Admin
            </p>
            <div className="space-y-0.5">{adminItems.map(renderNavLink)}</div>
          </>
        )}
      </nav>

      {/* User section */}
      <div className="px-5 py-4 border-t border-border">
        <div className="mb-3 min-w-0">
            <p className="text-sm font-medium text-ink truncate">{user?.name || 'Local'}</p>
            <p className="text-xs text-ink-subtle truncate">
              {REQUIRE_AUTH ? user?.email : 'Local single-user mode'}
            </p>
          </div>
        {REQUIRE_AUTH && (
          <button
            onClick={logout}
            className="w-full flex items-center gap-2 px-3 py-2 rounded-sm text-sm text-ink-muted hover:text-ink transition-colors"
          >
            <LogOut className="h-4 w-4" />
            <span>Sign out</span>
          </button>
        )}
      </div>
    </div>
  );
}
