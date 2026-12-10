import { useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { FolderLock, Loader2, Lock, LogOut, ShieldCheck, User, UserPlus, Users } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';

const navLinkClass = ({ isActive }) =>
  `inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
    isActive
      ? 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30'
      : 'text-slate-300 hover:bg-slate-800 hover:text-white'
  }`;

export default function Navbar() {
  const { user, isAuthenticated, loading, logout } = useAuth();
  const [loggingOut, setLoggingOut] = useState(false);
  const navigate = useNavigate();

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await logout();
      navigate('/login', {
        replace: true,
        state: { message: 'You have been logged out securely.' },
      });
    } finally {
      setLoggingOut(false);
    }
  };

  return (
    <header className="border-b border-slate-800 bg-slate-900/80 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
        <NavLink to="/" className="flex items-center gap-2.5 text-white">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400 ring-1 ring-emerald-500/30">
            <ShieldCheck className="h-5 w-5" />
          </span>
          <div>
            <span className="text-base font-semibold tracking-tight">TrustVault</span>
            <span className="ml-2 hidden rounded bg-slate-800 px-2 py-0.5 text-xs text-slate-400 sm:inline">
              Secure Vault
            </span>
          </div>
        </NavLink>

        <nav className="flex items-center gap-2">
          <NavLink to="/" end className={navLinkClass}>
            Overview
          </NavLink>

          {isAuthenticated && (
            <>
              <NavLink to="/vault" className={navLinkClass}>
                <FolderLock className="h-4 w-4" />
                Vault
              </NavLink>
              <NavLink to="/shared" className={navLinkClass}>
                <Users className="h-4 w-4" />
                Shared With Me
              </NavLink>
            </>
          )}

          {!loading && isAuthenticated ? (
            <div className="ml-1 flex items-center gap-2 border-l border-slate-800 pl-3">
              <span className="hidden items-center gap-1.5 text-xs font-medium text-slate-300 sm:inline-flex">
                <User className="h-3.5 w-3.5 text-emerald-400" />
                {user.name}
              </span>
              <button
                type="button"
                onClick={handleLogout}
                disabled={loggingOut}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/70 px-3 py-1.5 text-sm font-medium text-slate-200 transition hover:bg-slate-800 hover:text-white disabled:cursor-not-allowed disabled:opacity-60"
              >
                {loggingOut ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <LogOut className="h-4 w-4" />
                )}
                Logout
              </button>
            </div>
          ) : (
            !loading && (
              <>
                <NavLink to="/login" className={navLinkClass}>
                  <Lock className="h-4 w-4" />
                  Sign In
                </NavLink>
                <NavLink to="/register" className={navLinkClass}>
                  <UserPlus className="h-4 w-4" />
                  Register
                </NavLink>
              </>
            )
          )}
        </nav>
      </div>
    </header>
  );
}
