import React, { useState, useRef, useEffect } from 'react';
import {
  LayoutDashboard,
  Users,
  CalendarClock,
  CalendarCheck,
  UserX,
  History,
  BookOpen,
  Inbox,
  BarChart3,
  Settings,
  Bell,
  LogOut,
  Menu,
  X,
  CheckCheck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { cn } from './ui.tsx';

export interface NavItem {
  id: string;
  label: string;
  path: string;
  icon: React.ReactNode;
}

interface LayoutProps {
  currentPath: string;
  onNavigate: (path: string) => void;
  pageTitle: string;
  pageSubtitle?: string;
  headerAction?: React.ReactNode;
  children: React.ReactNode;
}

export const Layout: React.FC<LayoutProps> = ({
  currentPath,
  onNavigate,
  pageTitle,
  pageSubtitle,
  headerAction,
  children,
}) => {
  const {
    user,
    notifications,
    unreadCount,
    signOut,
    markNotificationRead,
    markAllNotificationsRead,
  } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const isMentor = user?.role === 'mentor';

  const navItems: NavItem[] = isMentor
    ? [
        {
          id: 'dashboard',
          label: 'Dashboard',
          path: '/dashboard',
          icon: <LayoutDashboard className="w-4 h-4" />,
        },
        {
          id: 'students',
          label: 'Students',
          path: '/students',
          icon: <Users className="w-4 h-4" />,
        },
        {
          id: 'sessions',
          label: 'Sessions',
          path: '/sessions',
          icon: <CalendarClock className="w-4 h-4" />,
        },
        {
          id: 'mark-attendance',
          label: 'Mark Attendance',
          path: '/attendance/mark',
          icon: <CalendarCheck className="w-4 h-4" />,
        },
        {
          id: 'absent-students',
          label: 'Absent Students',
          path: '/attendance/absent',
          icon: <UserX className="w-4 h-4" />,
        },
        {
          id: 'attendance-history',
          label: 'Attendance History',
          path: '/attendance/history',
          icon: <History className="w-4 h-4" />,
        },
        {
          id: 'assignments',
          label: 'Assignments',
          path: '/assignments',
          icon: <BookOpen className="w-4 h-4" />,
        },
        {
          id: 'submissions',
          label: 'Submissions',
          path: '/submissions',
          icon: <Inbox className="w-4 h-4" />,
        },
        {
          id: 'reports',
          label: 'Reports',
          path: '/reports',
          icon: <BarChart3 className="w-4 h-4" />,
        },
        {
          id: 'settings',
          label: 'Profile & Settings',
          path: '/settings',
          icon: <Settings className="w-4 h-4" />,
        },
      ]
    : [
        {
          id: 'dashboard',
          label: 'Dashboard',
          path: '/dashboard',
          icon: <LayoutDashboard className="w-4 h-4" />,
        },
        {
          id: 'attendance-history',
          label: 'Attendance History',
          path: '/attendance/history',
          icon: <History className="w-4 h-4" />,
        },
        {
          id: 'assignments',
          label: 'Assignments',
          path: '/assignments',
          icon: <BookOpen className="w-4 h-4" />,
        },
        {
          id: 'settings',
          label: 'Profile & Settings',
          path: '/settings',
          icon: <Settings className="w-4 h-4" />,
        },
      ];

  const isNavActive = (itemPath: string) => {
    if (currentPath === itemPath) return true;
    if (itemPath === '/students' && currentPath.startsWith('/students/')) return true;
    if (itemPath === '/sessions' && currentPath.startsWith('/sessions/')) return true;
    if (itemPath === '/assignments' && currentPath.startsWith('/assignments/')) return true;
    return false;
  };

  const handleNavClick = (path: string) => {
    onNavigate(path);
    setMobileMenuOpen(false);
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white border-r border-slate-200 w-64">
      <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200">
        <button
          type="button"
          onClick={() => handleNavClick('/dashboard')}
          className="flex items-center gap-2.5 text-left focus:outline-none"
        >
          <span className="w-7 h-7 rounded-lg bg-indigo-700 text-white flex items-center justify-center font-display text-xs font-semibold">
            IT
          </span>
          <span className="font-display font-semibold text-base text-slate-900 tracking-tight">
            InternTrack
          </span>
        </button>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900"
          aria-label="Close navigation"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        {navItems.map((item) => {
          const active = isNavActive(item.path);
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNavClick(item.path)}
              className={cn(
                'w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap',
                active
                  ? 'bg-indigo-50 text-indigo-800'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              )}
            >
              <span className={active ? 'text-indigo-700' : 'text-slate-400'}>
                {item.icon}
              </span>
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-slate-200">
        <div className="flex items-center gap-3">
          {user?.avatarUrl ? (
            <img
              src={user.avatarUrl}
              alt={user.fullName}
              referrerPolicy="no-referrer"
              className="w-9 h-9 rounded-full object-cover border border-slate-200 shrink-0"
            />
          ) : (
            <div className="w-9 h-9 rounded-full bg-indigo-100 text-indigo-800 flex items-center justify-center text-xs font-semibold shrink-0">
              {user?.fullName?.slice(0, 2).toUpperCase() || 'U'}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-slate-900 truncate">
              {user?.fullName}
            </p>
            <p className="text-xs text-slate-500 truncate">
              {isMentor ? 'Mentor / Admin' : 'Internship Student'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={signOut}
          className="mt-3 w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg border border-slate-200 transition-colors"
        >
          <LogOut className="w-3.5 h-3.5" />
          Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop sidebar */}
      <aside className="hidden lg:block shrink-0">{sidebarContent}</aside>

      {/* Mobile drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative z-10 h-full">{sidebarContent}</div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 hover:bg-slate-100"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-semibold text-slate-900 truncate">
                {pageTitle}
              </h1>
              {pageSubtitle && (
                <p className="text-xs text-slate-500 truncate hidden sm:block">
                  {pageSubtitle}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {headerAction}

            <div className="relative" ref={notifRef}>
              <button
                type="button"
                onClick={() => setNotifOpen((prev) => !prev)}
                className="relative p-2 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 border border-slate-200 transition-colors"
                aria-label="Notifications"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-md bg-indigo-700 text-white text-[10px] font-semibold flex items-center justify-center tabular-nums">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white border border-slate-200 rounded-xl shadow-lg z-40 overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
                    <span className="text-sm font-semibold text-slate-900">
                      Notifications
                    </span>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={markAllNotificationsRead}
                        className="inline-flex items-center gap-1 text-xs font-medium text-indigo-700 hover:text-indigo-800"
                      >
                        <CheckCheck className="w-3.5 h-3.5" />
                        Mark all read
                      </button>
                    )}
                  </div>
                  <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                    {notifications.length === 0 ? (
                      <div className="py-8 px-4 text-center text-sm text-slate-500">
                        No notifications yet.
                      </div>
                    ) : (
                      notifications.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={async () => {
                            if (!n.isRead) await markNotificationRead(n.id);
                            setNotifOpen(false);
                            if (n.relatedEntityType === 'assignment' && n.relatedEntityId) {
                              onNavigate(`/assignments/${n.relatedEntityId}`);
                            } else if (n.relatedEntityType === 'attendance') {
                              onNavigate('/attendance/history');
                            }
                          }}
                          className={cn(
                            'w-full text-left px-4 py-3 hover:bg-slate-50 transition-colors',
                            !n.isRead ? 'bg-indigo-50/40' : 'bg-white'
                          )}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="text-xs font-semibold text-slate-900">
                              {n.title}
                            </span>
                            <span className="text-[11px] text-slate-400 whitespace-nowrap tabular-nums">
                              {new Date(n.createdAt).toLocaleDateString()}
                            </span>
                          </div>
                          <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                            {n.message}
                          </p>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
};
