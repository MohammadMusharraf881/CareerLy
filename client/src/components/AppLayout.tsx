import { useEffect, useMemo, useRef, useState } from 'react';
import { NavLink, Outlet, useNavigate, useLocation, Link } from 'react-router-dom';
import {
  LayoutDashboard,
  UserCheck,
  FileText,
  Settings,
  LogOut,
  Bell,
  Menu,
  X,
  Target,
  MessageSquare,
  ChevronDown,
  ChevronRight,
  FileEdit,
  Map,
  PlayCircle,
  ClipboardCheck,
  Compass,
  Bot,
  Search,
  Sparkles,
  Scale,
  BellRing,
  Building2,
  BarChart3,
  ShieldCheck,
  Flag,
  Globe,
  BookOpen,
  Users,
  Network,
  PieChart,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { api } from '../api/client';

interface NavGroup {
  id: string;
  label: string;
  collapsible?: boolean;
  items: Array<{ to: string; label: string; icon: typeof LayoutDashboard }>;
}

const NAV_GROUPS: NavGroup[] = [
  {
    id: 'workspace',
    label: 'Workspace',
    collapsible: false,
    items: [
      { to: '/dashboard', label: 'Overview', icon: LayoutDashboard },
      { to: '/prep-dashboard', label: 'Preparation Hub', icon: Compass },
      { to: '/profile', label: 'My Career Profile', icon: UserCheck },
      { to: '/resume', label: 'Resume Upload', icon: FileText },
    ],
  },
  {
    id: 'discovery',
    label: 'Job Discovery & Tracker',
    collapsible: true,
    items: [
      { to: '/discover', label: 'Discover Jobs', icon: Search },
      { to: '/recommendations', label: 'Recommended For You', icon: Sparkles },
      { to: '/jobs', label: 'Saved Jobs & Tracker', icon: Target },
      { to: '/compare', label: 'Job Comparison', icon: Scale },
      { to: '/alerts', label: 'Job Alerts', icon: BellRing },
      { to: '/companies', label: 'Company Explorer', icon: Building2 },
    ],
  },
  {
    id: 'preparation',
    label: 'Preparation & Learning',
    collapsible: true,
    items: [
      { to: '/resume-improvement', label: 'Resume Studio', icon: FileEdit },
      { to: '/roadmaps', label: 'Learning Roadmaps', icon: Map },
      { to: '/learning-resources', label: 'Learning & Transitions', icon: BookOpen },
      { to: '/interview-prep', label: 'Interview Prep', icon: MessageSquare },
      { to: '/mock-interview', label: 'Mock Interviews', icon: PlayCircle },
      { to: '/assessments', label: 'Assessment Practice', icon: ClipboardCheck },
      { to: '/assistant', label: 'Career Companion', icon: Bot },
    ],
  },
  {
    id: 'intelligence',
    label: 'Career Intelligence',
    collapsible: true,
    items: [
      { to: '/readiness', label: 'Readiness & Actions', icon: ShieldCheck },
      { to: '/career-analytics', label: 'Career Analytics', icon: BarChart3 },
      { to: '/discovery-analytics', label: 'Discovery Metrics', icon: PieChart },
      { to: '/goals', label: 'Goals & Reports', icon: Flag },
    ],
  },
  {
    id: 'ecosystem',
    label: 'Ecosystem & Showcase',
    collapsible: true,
    items: [
      { to: '/portfolio', label: 'Career Portfolio', icon: Globe },
      { to: '/mentors', label: 'Mentor Network', icon: Users },
      { to: '/ecosystem', label: 'Campus & Employers', icon: Network },
    ],
  },
];

export function AppLayout() {
  const { user, logout } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<
    Array<{ id: string; message: string; type: 'info' | 'warning' | 'success'; path: string }>
  >([]);

  const activeGroupId = useMemo(() => {
    const found = NAV_GROUPS.find((g) =>
      g.items.some((item) => location.pathname === item.to || location.pathname.startsWith(`${item.to}/`))
    );
    return found?.id ?? 'workspace';
  }, [location.pathname]);

  const currentPageLabel = useMemo(() => {
    for (const g of NAV_GROUPS) {
      const match = g.items.find(
        (item) => location.pathname === item.to || location.pathname.startsWith(`${item.to}/`)
      );
      if (match) return { group: g.label, page: match.label };
    }
    if (location.pathname === '/settings') return { group: 'Account', page: 'Settings' };
    return { group: 'Workspace', page: 'Careerly' };
  }, [location.pathname]);

  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({
    workspace: true,
    discovery: true,
    preparation: true,
    intelligence: true,
    ecosystem: false,
  });

  // Always auto-expand the group containing the active route
  useEffect(() => {
    setExpandedGroups((prev) => ({ ...prev, [activeGroupId]: true }));
  }, [activeGroupId]);

  // Refresh notifications when navigating between workflows
  useEffect(() => {
    api.dashboard
      .get()
      .then((d) => setNotifications(d.notifications))
      .catch(() => {});
  }, [location.pathname]);

  // Close menus/drawer on Escape and outside click
  const headerMenusRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setUserMenuOpen(false);
        setNotifOpen(false);
        setMobileMenuOpen(false);
      }
    };
    const onMouseDown = (e: MouseEvent) => {
      if (headerMenusRef.current && !headerMenusRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false);
        setNotifOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onMouseDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onMouseDown);
    };
  }, []);

  const toggleGroup = (id: string) => {
    setExpandedGroups((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleLogout = async () => {
    await logout();
    showToast('You have been logged out.', 'info');
    navigate('/login');
  };

  const initials = (user?.fullName || 'U')
    .split(' ')
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  const renderSidebar = (isMobile = false) => (
    <div className="flex flex-col h-full bg-white border-r border-slate-200 w-64">
      <div className="h-16 flex items-center gap-2.5 px-5 border-b border-slate-200 shrink-0">
        <Link to="/" className="flex items-center gap-2.5 hover:opacity-90">
          <div className="h-8 w-8 rounded-lg bg-indigo-600 flex items-center justify-center text-white font-bold text-sm shadow-sm">
            C
          </div>
          <span className="text-lg font-bold tracking-tight text-slate-900">Careerly</span>
        </Link>
        {isMobile ? (
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close navigation menu"
            className="ml-auto p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        ) : (
          <span className="ml-auto text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700">
            Platform
          </span>
        )}
      </div>

      <nav className="flex-1 px-3 py-4 space-y-3 overflow-y-auto" aria-label="Primary navigation">
        {NAV_GROUPS.map((group) => {
          const isOpen = !group.collapsible || Boolean(expandedGroups[group.id]);
          return (
            <div key={group.id}>
              {group.collapsible ? (
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => toggleGroup(group.id)}
                  className="w-full flex items-center justify-between px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500 hover:text-slate-800 rounded-md"
                >
                  <span>{group.label}</span>
                  {isOpen ? (
                    <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                  )}
                </button>
              ) : (
                <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  {group.label}
                </p>
              )}

              {isOpen && (
                <div className="mt-1 space-y-0.5">
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    return (
                      <NavLink
                        key={item.to}
                        to={item.to}
                        onClick={() => setMobileMenuOpen(false)}
                        className={({ isActive }) =>
                          `flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                            isActive
                              ? 'bg-indigo-50 text-indigo-700 font-semibold'
                              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                          }`
                        }
                      >
                        <Icon className="h-4 w-4 shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </NavLink>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}

        <div className="pt-2 border-t border-slate-100">
          <NavLink
            to="/settings"
            onClick={() => setMobileMenuOpen(false)}
            className={({ isActive }) =>
              `flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                isActive
                  ? 'bg-indigo-50 text-indigo-700 font-semibold'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`
            }
          >
            <Settings className="h-4 w-4 shrink-0" />
            <span>Settings</span>
          </NavLink>
        </div>
      </nav>

      <div className="p-3 border-t border-slate-200 shrink-0">
        <button
          type="button"
          onClick={handleLogout}
          className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium text-slate-600 hover:bg-rose-50 hover:text-rose-700 transition-colors"
        >
          <LogOut className="h-4 w-4" />
          <span>Log out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-slate-50">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-indigo-600 focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
      >
        Skip to main content
      </a>

      {/* Desktop Sidebar */}
      <aside className="hidden lg:block shrink-0 sticky top-0 h-screen">{renderSidebar(false)}</aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex" role="dialog" aria-modal="true" aria-label="Navigation menu">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative z-50 flex flex-col h-full">{renderSidebar(true)}</div>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Topbar */}
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              aria-expanded={mobileMenuOpen}
              className="lg:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="lg:hidden flex items-center gap-2">
              <div className="h-7 w-7 rounded-md bg-indigo-600 flex items-center justify-center text-white font-bold text-xs">
                C
              </div>
              <span className="font-bold text-slate-900">Careerly</span>
            </div>
            <div className="hidden lg:flex items-center gap-2 text-xs text-slate-500">
              <span>{currentPageLabel.group}</span>
              <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
              <span className="font-semibold text-slate-800">{currentPageLabel.page}</span>
            </div>
          </div>

          <div ref={headerMenusRef} className="flex items-center gap-2 sm:gap-3 ml-auto">
            <Link
              to="/assistant"
              className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-indigo-50 hover:border-indigo-200 hover:text-indigo-700 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors"
            >
              <Bot className="h-3.5 w-3.5 text-indigo-600" />
              <span>Career Companion</span>
            </Link>

            {/* Notifications */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setNotifOpen((o) => !o);
                  setUserMenuOpen(false);
                }}
                aria-label="Notifications"
                aria-haspopup="true"
                aria-expanded={notifOpen}
                className="relative p-2 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-700"
              >
                <Bell className="h-5 w-5" />
                {notifications.length > 0 && (
                  <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-indigo-600" />
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-2rem)] bg-white rounded-xl border border-slate-200 shadow-lg py-2 z-40">
                  <div className="px-4 py-2 border-b border-slate-100 flex items-center justify-between">
                    <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                      Notifications
                    </span>
                    <span className="text-xs text-slate-400">{notifications.length}</span>
                  </div>
                  {notifications.length === 0 ? (
                    <p className="px-4 py-4 text-sm text-slate-500">You are all caught up.</p>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {notifications.map((n) => (
                        <Link
                          key={n.id}
                          to={n.path}
                          onClick={() => setNotifOpen(false)}
                          className="block px-4 py-3 text-sm text-slate-700 hover:bg-slate-50"
                        >
                          {n.message}
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* User Menu */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setUserMenuOpen((o) => !o);
                  setNotifOpen(false);
                }}
                aria-haspopup="true"
                aria-expanded={userMenuOpen}
                className="flex items-center gap-2.5 pl-2 pr-3 py-1.5 rounded-lg hover:bg-slate-100 transition-colors"
              >
                <div className="h-8 w-8 rounded-full bg-indigo-100 text-indigo-700 flex items-center justify-center text-xs font-semibold">
                  {initials}
                </div>
                <div className="hidden sm:block text-left">
                  <p className="text-sm font-medium text-slate-900 leading-tight">
                    {user?.fullName}
                  </p>
                  <p className="text-xs text-slate-500 leading-tight">{user?.email}</p>
                </div>
                <ChevronDown className="h-4 w-4 text-slate-400" />
              </button>

              {userMenuOpen && (
                <div className="absolute right-0 mt-2 w-56 bg-white rounded-xl border border-slate-200 shadow-lg py-1.5 z-40">
                  <div className="px-4 py-2 border-b border-slate-100 sm:hidden">
                    <p className="text-sm font-medium text-slate-900">{user?.fullName}</p>
                    <p className="text-xs text-slate-500 truncate">{user?.email}</p>
                  </div>
                  <Link
                    to="/profile"
                    onClick={() => setUserMenuOpen(false)}
                    className="block px-4 py-2 text-sm text-slate-700 hover:bg-slate-50"
                  >
                    My Career Profile
                  </Link>
                  <Link
                    to="/settings"
                    onClick={() => setUserMenuOpen(false)}
                    className="block px-4 py-2 text-sm text-slate-700 hover:bg-slate-50"
                  >
                    Account Settings
                  </Link>
                  <div className="my-1 border-t border-slate-100" />
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="w-full text-left px-4 py-2 text-sm text-rose-600 hover:bg-rose-50"
                  >
                    Log out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Page Content */}
        <main id="main-content" className="flex-1 p-4 sm:p-6 lg:p-8 max-w-6xl w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
