import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ChevronDown, KeyRound, LogOut, Menu, PanelLeftClose, PanelLeftOpen, User } from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../../context/AuthContext';
import { usePlatformView } from '../../context/PlatformViewContext';
import { ROLE_LABELS, initials, labelize } from '../../lib/format';
import ChangePasswordModal from './ChangePasswordModal';
import OrgSwitcher from './OrgSwitcher';
import OrgLogo from '../ui/OrgLogo';

function routeTitle(pathname) {
  const seg = pathname.split('/').filter(Boolean).pop();
  if (!seg || seg === 'home') return 'Overview';
  return labelize(seg.replace(/-/g, '_'));
}

export default function Topbar({ collapsed, onToggleCollapse, onOpenMobile }) {
  const { user, logout } = useAuth();
  const { org } = usePlatformView();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const menuRef = useRef(null);

  useEffect(() => {
    if (!menuOpen) return undefined;
    const onClick = (event) => {
      if (menuRef.current && !menuRef.current.contains(event.target)) setMenuOpen(false);
    };
    const onKey = (event) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  const handleLogout = async () => {
    setMenuOpen(false);
    await logout();
    toast.success('Signed out');
    navigate('/login', { replace: true });
  };

  const isSuper = user?.role === 'super_admin';

  return (
    <header className="sticky top-0 z-20 flex h-14 shrink-0 w-full items-center gap-3 border-b border-slate-200/80 bg-white/95 px-4 backdrop-blur-md sm:px-6">
      <button
        type="button"
        onClick={onOpenMobile}
        className="rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 lg:hidden"
        aria-label="Open menu"
      >
        <Menu className="h-5 w-5" />
      </button>
      <button
        type="button"
        onClick={onToggleCollapse}
        className="hidden rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 lg:inline-flex"
        aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
      >
        {collapsed ? <PanelLeftOpen className="h-[18px] w-[18px]" /> : <PanelLeftClose className="h-[18px] w-[18px]" />}
      </button>

      {(user?.organisation || org) && <OrgLogo org={user?.organisation || org} size="sm" className="lg:hidden" />}
      <div className="hidden items-center gap-2 text-[13px] sm:flex">
        <span className="text-slate-400">Portal</span>
        <span className="text-slate-300">/</span>
        <span className="font-medium text-slate-800">{routeTitle(pathname)}</span>
      </div>
      <div className="min-w-0 flex-1" />

      {isSuper && <OrgSwitcher />}

      <div className="relative" ref={menuRef}>
        <button
          type="button"
          onClick={() => setMenuOpen((open) => !open)}
          className="flex items-center gap-2 rounded-lg p-1 pr-2 transition hover:bg-slate-100/80"
          aria-haspopup="menu"
          aria-expanded={menuOpen}
        >
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-purple-600 text-[11px] font-semibold text-white">
            {initials(user?.name)}
          </span>
          <span className="hidden text-left leading-tight sm:block">
            <span className="block max-w-[10rem] truncate text-[13px] font-medium text-slate-900">{user?.name}</span>
          </span>
          <ChevronDown className="hidden h-3.5 w-3.5 text-slate-400 sm:block" />
        </button>

        {menuOpen && (
          <div
            role="menu"
            className="animate-slide-up absolute right-0 mt-2 w-64 max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-slate-200/80 bg-white py-1.5 shadow-soft-lg"
          >
            <div className="border-b border-slate-100 px-4 py-3">
              <p className="truncate text-sm font-semibold text-slate-900">{user?.name}</p>
              <p className="truncate text-xs text-slate-500">{user?.email}</p>
              <p className="mt-1 inline-block rounded bg-purple-50 px-1.5 py-0.5 text-[11px] font-medium text-purple-700">
                {ROLE_LABELS[user?.role]}
              </p>
            </div>
            <div className="p-1.5">
              {user?.role === 'student' && (
                <Link
                  to="/student/profile"
                  role="menuitem"
                  onClick={() => setMenuOpen(false)}
                  className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-slate-700 transition hover:bg-slate-50 hover:text-slate-900"
                >
                  <User className="h-4 w-4 text-slate-400" /> My profile
                </Link>
              )}
              {/* Students don't manage their own password; the hostel office resets it for them. */}
              {user?.role !== 'student' && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    setPasswordOpen(true);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm text-slate-700 transition hover:bg-slate-50 hover:text-slate-900"
                >
                  <KeyRound className="h-4 w-4 text-slate-400" /> Change password
                </button>
              )}
              <button
                type="button"
                role="menuitem"
                onClick={handleLogout}
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm font-medium text-red-600 transition hover:bg-red-50"
              >
                <LogOut className="h-4 w-4" /> Sign out
              </button>
            </div>
          </div>
        )}
      </div>

      {user?.role !== 'student' && <ChangePasswordModal open={passwordOpen} onClose={() => setPasswordOpen(false)} />}
    </header>
  );
}
