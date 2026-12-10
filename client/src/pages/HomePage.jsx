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
      <section className="pastel-card relative overflow-hidden p-6 sm:p-8">
        <div className="flex flex-col justify-between gap-6 md:flex-row md:items-center">
          <div className="space-y-2.5">
            <span className="pastel-badge-pink px-3 py-1">
              SNOVASYS Fresher Hiring Challenge 2026
            </span>
            <h1 className="text-2xl font-bold tracking-tight text-[#594568] sm:text-3xl">
              TrustVault Workspace Initialized
            </h1>
            <p className="max-w-2xl text-sm leading-relaxed text-[#5D5366] sm:text-base">
              Full-stack project foundation with React, Vite, Tailwind CSS, Express, MongoDB
              Atlas, GridFS-ready storage architecture, and hardened server-side sessions.
            </p>
          </div>

          <div className="pastel-subcard shrink-0 p-4 sm:min-w-72">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#594568]">
                <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#BDD7F2] bg-[#DCEBFA] text-[#342D3A]">
                  <Server className="h-4 w-4" />
                </span>
                API Health Check
              </div>
              <button
                type="button"
                onClick={handleRefresh}
                className="pastel-btn-secondary px-2.5 py-1 text-xs"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Refresh
              </button>
            </div>

            <div className="mt-3 flex items-center gap-2 text-xs">
              <Activity
                className={`h-4 w-4 shrink-0 ${
                  health.status === 'online'
                    ? 'text-[#2D6E4B]'
                    : health.status === 'offline'
                      ? 'text-[#9A3352]'
                      : 'text-[#8C5E1A]'
                }`}
              />
              {health.status === 'checking' && (
                <span className="font-medium text-[#7A531C]">Checking GET /api/health...</span>
              )}
              {health.status === 'online' && (
                <span className="font-medium text-[#24563A]">
                  Connected ({health.data?.service} — DB: {health.data?.database})
                </span>
              )}
              {health.status === 'offline' && (
                <span className="font-medium text-[#742942]">Backend unreachable: {health.error}</span>
              )}
            </div>
          </div>
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-2">
        {plannedModules.map(({ title, description, icon: Icon }, idx) => {
          const iconContainers = [
            'border-[#CDBCEB] bg-[#E8DDF5] text-[#594568]',
            'border-[#BDD7F2] bg-[#DCEBFA] text-[#2E4C6B]',
            'border-[#EBC1CE] bg-[#F8DDE5] text-[#6C344A]',
            'border-[#E2D6C3] bg-[#F3EBDD] text-[#594568]',
          ];
          return (
            <div
              key={title}
              className="pastel-card p-5 transition-all duration-150 hover:-translate-y-0.5 hover:border-[#CDBCEB]"
            >
              <div className="flex items-start gap-3.5">
                <div
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${
                    iconContainers[idx % iconContainers.length]
                  }`}
                >
                  <Icon className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-[#594568]">{title}</h2>
                  <p className="mt-1 text-sm leading-relaxed text-[#5D5366]">{description}</p>
                </div>
              </div>
            </div>
          );
        })}
      </section>
    </div>
  );
}
