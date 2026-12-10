import { useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { FolderLock, Loader2, Lock, LogOut, ShieldCheck, User, UserPlus, Users } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';

const navLinkClass = ({ isActive }) =>
  `inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-sm font-medium transition-all duration-150 ${
    isActive
      ? 'border border-[#CDBCEB] bg-[#E8DDF5] text-[#594568] shadow-xs'
      : 'border border-transparent text-[#594568]/85 hover:bg-[#F3EBDD]/70 hover:text-[#342D3A]'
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
    <header className="sticky top-0 z-30 border-b border-[#E8DDF5] bg-white/90 shadow-[0_4px_20px_-14px_rgba(89,69,104,0.18)] backdrop-blur">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
        <NavLink to="/" className="flex items-center gap-2.5 text-[#342D3A]">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#CDBCEB] bg-[#E8DDF5] text-[#594568] shadow-xs">
            <ShieldCheck className="h-5 w-5" />
          </span>
          <div>
            <span className="text-base font-bold tracking-tight text-[#594568]">TrustVault</span>
            <span className="ml-2 hidden rounded-full border border-[#E4D9C8] bg-[#F3EBDD] px-2.5 py-0.5 text-xs font-medium text-[#594568] sm:inline">
              Secure Vault
            </span>
          </div>
        </NavLink>

        <nav className="flex flex-wrap items-center gap-1.5 sm:gap-2">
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
            <div className="ml-1 flex items-center gap-2 border-l border-[#E8DDF5] pl-3">
              <span className="hidden items-center gap-1.5 rounded-full border border-[#BDD7F2] bg-[#DCEBFA]/70 px-2.5 py-1 text-xs font-medium text-[#342D3A] sm:inline-flex">
                <User className="h-3.5 w-3.5 text-[#594568]" />
                {user.name}
              </span>
              <button
                type="button"
                onClick={handleLogout}
                disabled={loggingOut}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#EBC1CE] bg-[#F8DDE5]/80 px-3 py-1.5 text-sm font-medium text-[#594568] transition-all duration-150 hover:border-[#DFA8B9] hover:bg-[#F3CDD8] hover:text-[#342D3A] disabled:cursor-not-allowed disabled:opacity-60"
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
