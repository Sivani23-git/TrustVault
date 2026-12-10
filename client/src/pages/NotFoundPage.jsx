import { AlertTriangle } from 'lucide-react';
import { Link } from 'react-router-dom';

export default function NotFoundPage() {
  return (
    <div className="pastel-card mx-auto max-w-md p-8 text-center">
      <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-[#E8CFA5] bg-[#FAF0DC] text-[#7A531C]">
        <AlertTriangle className="h-7 w-7" />
      </div>
      <h1 className="mt-4 text-xl font-semibold text-[#594568]">Page Not Found</h1>
      <p className="mt-2 text-sm text-[#665970]">
        The requested route does not exist in TrustVault.
      </p>
      <Link to="/" className="pastel-btn-primary mt-6">
        Return to Overview
      </Link>
    </div>
  );
}
