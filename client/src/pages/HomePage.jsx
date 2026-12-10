import { useEffect, useState } from 'react';
import {
  Activity,
  FileKey2,
  History,
  LockKeyhole,
  RefreshCw,
  Server,
  Share2,
} from 'lucide-react';
import axiosClient from '../api/axiosClient';

const plannedModules = [
  {
    title: 'Server-Side Authentication',
    description: 'Bcrypt password hashing with HttpOnly MongoDB-backed sessions.',
    icon: LockKeyhole,
  },
  {
    title: 'Private GridFS Storage',
    description: 'Documents stored privately in MongoDB GridFS without static exposure.',
    icon: FileKey2,
  },
  {
    title: 'Controlled Sharing',
    description: 'Granular access permissions enforced strictly on the backend.',
    icon: Share2,
  },
  {
    title: 'Audit Trail',
    description: 'Tamper-evident activity logging for sensitive document actions.',
    icon: History,
  },
];

export default function HomePage() {
  const [health, setHealth] = useState({ status: 'checking', data: null, error: null });

  const fetchHealth = async () => {
    try {
      const { data } = await axiosClient.get('/health');
      setHealth({ status: 'online', data, error: null });
    } catch (err) {
      setHealth({ status: 'offline', data: null, error: err.message });
    }
  };

  const handleRefresh = () => {
    setHealth({ status: 'checking', data: null, error: null });
    fetchHealth();
  };

  useEffect(() => {
    let active = true;
    axiosClient
      .get('/health')
      .then(({ data }) => {
        if (active) setHealth({ status: 'online', data, error: null });
      })
      .catch((err) => {
        if (active) setHealth({ status: 'offline', data: null, error: err.message });
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="space-y-8">
      <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6 sm:p-8">
        <div className="flex flex-col justify-between gap-6 md:flex-row md:items-center">
          <div className="space-y-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300 ring-1 ring-emerald-500/25">
              SNOVASYS Fresher Hiring Challenge 2026
            </span>
            <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
              TrustVault Workspace Initialized
            </h1>
            <p className="max-w-2xl text-sm text-slate-400 sm:text-base">
              Full-stack project foundation with React, Vite, Tailwind CSS, Express, MongoDB
              Atlas, GridFS-ready storage architecture, and hardened server-side sessions.
            </p>
          </div>

          <div className="shrink-0 rounded-xl border border-slate-800 bg-slate-950/80 p-4 sm:min-w-72">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-2 text-sm font-medium text-slate-200">
                <Server className="h-4 w-4 text-emerald-400" />
                API Health Check
              </div>
              <button
                type="button"
                onClick={handleRefresh}
                className="inline-flex items-center gap-1 rounded-md border border-slate-700 px-2.5 py-1 text-xs font-medium text-slate-300 transition hover:bg-slate-800 hover:text-white"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Refresh
              </button>
            </div>

            <div className="mt-3 flex items-center gap-2 text-xs">
              <Activity
                className={`h-4 w-4 ${
                  health.status === 'online'
                    ? 'text-emerald-400'
                    : health.status === 'offline'
                      ? 'text-rose-400'
                      : 'text-amber-400'
                }`}
              />
              {health.status === 'checking' && (
                <span className="text-amber-300">Checking GET /api/health...</span>
              )}
              {health.status === 'online' && (
                <span className="text-emerald-300">
                  Connected ({health.data?.service} — DB: {health.data?.database})
                </span>
              )}
              {health.status === 'offline' && (
                <span className="text-rose-300">Backend unreachable: {health.error}</span>
              )}
            </div>
          </div>
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-2">
        {plannedModules.map(({ title, description, icon: Icon }) => (
          <div
            key={title}
            className="rounded-xl border border-slate-800 bg-slate-900/50 p-5 transition hover:border-slate-700"
          >
            <div className="flex items-start gap-3.5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-800 text-emerald-400">
                <Icon className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-white">{title}</h2>
                <p className="mt-1 text-sm text-slate-400">{description}</p>
              </div>
            </div>
          </div>
        ))}
      </section>
    </div>
  );
}
