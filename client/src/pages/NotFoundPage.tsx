import { Link } from 'react-router-dom';
import { ArrowLeft, Compass, LayoutDashboard, LogIn } from 'lucide-react';
import { PublicFooter, PublicNavbar } from '../components/PublicNav';
import { useAuth } from '../context/AuthContext';

export function NotFoundPage() {
  const { user } = useAuth();

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <PublicNavbar />

      <main className="flex-1 flex items-center justify-center px-4 py-16 sm:px-6">
        <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm sm:p-10">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
            <Compass className="h-6 w-6" />
          </div>

          <p className="mt-4 text-xs font-semibold uppercase tracking-wider text-indigo-600">
            404 · Page Not Found
          </p>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900">
            We couldn&apos;t find that page
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            The URL you entered may have been moved, mistyped, or no longer exists. You can return
            to the Careerly homepage or sign in to your workspace.
          </p>

          <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
            <Link
              to="/"
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 transition-colors"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Careerly Home</span>
            </Link>

            {user ? (
              <Link
                to="/dashboard"
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
              >
                <LayoutDashboard className="h-4 w-4" />
                <span>Go to Dashboard</span>
              </Link>
            ) : (
              <Link
                to="/login"
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
              >
                <LogIn className="h-4 w-4" />
                <span>Log in</span>
              </Link>
            )}
          </div>
        </div>
      </main>

      <PublicFooter />
    </div>
  );
}
