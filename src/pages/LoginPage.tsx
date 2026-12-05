import React, { useState } from 'react';
import { CalendarCheck, FileUp, TrendingUp, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { AlertBanner, Button, Card } from '../components/ui.tsx';

export const LoginPage: React.FC = () => {
  const { signInWithGoogle, authError } = useAuth();
  const [signingIn, setSigningIn] = useState(false);
  const [logoLoaded, setLogoLoaded] = useState(true);

  const handleGoogleSignIn = async () => {
    setSigningIn(true);
    try {
      await signInWithGoogle();
    } finally {
      setSigningIn(false);
    }
  };

  const highlights = [
    {
      icon: CalendarCheck,
      title: 'Daily Attendance',
      description: 'Track your online training sessions.',
      iconColor: 'text-emerald-400',
    },
    {
      icon: FileUp,
      title: 'Assignment Submissions',
      description: 'Submit your work through links and files.',
      iconColor: 'text-indigo-300',
    },
    {
      icon: TrendingUp,
      title: 'Progress Tracking',
      description: 'Monitor your attendance and learning progress.',
      iconColor: 'text-sky-300',
    },
  ];

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center py-8 px-4 sm:px-6 lg:px-8">
      <div className="max-w-5xl w-full mx-auto grid grid-cols-1 lg:grid-cols-12 rounded-2xl overflow-hidden border border-slate-200 bg-white shadow-sm">
        {/* Left Side – Elvtcareer_incubation Branding Section */}
        <section className="lg:col-span-7 bg-[#0b1b3b] text-white p-8 sm:p-10 flex flex-col justify-between">
          <div>
            {/* Organization Identity Header */}
            <div className="flex flex-wrap items-center gap-4 pb-6 border-b border-white/10">
              {logoLoaded && (
                <div className="bg-white rounded-xl px-3 py-2 shrink-0 flex items-center justify-center shadow-xs">
                  <img
                    src="/elvtcareer-logo.png"
                    alt="Elvtcareer_incubation logo"
                    className="h-11 w-auto max-w-[160px] object-contain"
                    onError={() => setLogoLoaded(false)}
                  />
                </div>
              )}
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-indigo-300">
                  Official Internship Portal
                </p>
                <h2 className="text-lg sm:text-xl font-semibold tracking-tight text-white mt-0.5 break-words">
                  Elvtcareer_incubation
                </h2>
                <p className="text-xs text-slate-300 mt-0.5">
                  Internship &amp; Career Development
                </p>
              </div>
            </div>

            {/* Hero Headline & Description */}
            <div className="mt-8">
              <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight leading-tight text-balance text-white">
                Welcome to Your Internship Journey.
              </h1>
              <p className="mt-4 text-slate-300 text-sm sm:text-base leading-relaxed max-w-xl">
                Learn, build skills, complete assignments, and track your progress with
                Elvtcareer_incubation.
              </p>
            </div>

            {/* Three Feature Highlights */}
            <div className="mt-8 space-y-4">
              {highlights.map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.title}
                    className="flex items-start gap-3.5 rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3.5"
                  >
                    <div className="w-9 h-9 rounded-lg bg-white/10 flex items-center justify-center shrink-0 mt-0.5">
                      <Icon className={`w-4 h-4 ${item.iconColor}`} />
                    </div>
                    <div>
                      <h3 className="text-sm font-medium text-white">{item.title}</h3>
                      <p className="text-xs text-slate-300 mt-0.5 leading-relaxed">
                        {item.description}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Bottom Provider Attribution */}
          <div className="mt-8 pt-6 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300">
            <span className="font-medium text-white">
              Powered by Elvtcareer_incubation
            </span>
            <span className="text-slate-400">Managed with InternTrack</span>
          </div>
        </section>

        {/* Right Side – InternTrack Authentication Section */}
        <section className="lg:col-span-5 bg-white p-8 sm:p-10 flex flex-col justify-center">
          <Card className="border-0 shadow-none p-0">
            {/* InternTrack Platform Identity */}
            <div className="flex items-center gap-2.5">
              <span className="w-8 h-8 rounded-lg bg-indigo-700 text-white flex items-center justify-center font-display text-xs font-semibold shadow-xs">
                IT
              </span>
              <div>
                <span className="font-display font-semibold text-base text-slate-900 tracking-tight block leading-none">
                  InternTrack
                </span>
                <span className="text-[11px] text-slate-500 mt-1 block leading-none">
                  Internship Management Platform
                </span>
              </div>
            </div>

            <div className="mt-7">
              <h2 className="text-2xl font-semibold text-slate-900 tracking-tight">
                Sign in to InternTrack
              </h2>
              <p className="text-sm text-slate-500 mt-2 leading-relaxed">
                Access your internship dashboard using your registered Google account.
              </p>
            </div>

            {authError && (
              <div className="mt-5">
                <AlertBanner type="error" message={authError} />
              </div>
            )}

            <div className="mt-7">
              <Button
                type="button"
                variant="secondary"
                size="lg"
                onClick={handleGoogleSignIn}
                disabled={signingIn}
                className="w-full py-3 text-sm font-medium bg-[#0b1b3b] hover:bg-[#132957] border-[#0b1b3b]"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                  />
                </svg>
                {signingIn ? 'Signing in...' : 'Continue with Google'}
              </Button>
            </div>

            <div className="mt-8 pt-6 border-t border-slate-200 space-y-3.5 text-xs text-slate-600">
              <div className="rounded-lg bg-slate-50 border border-slate-200/80 p-3.5 space-y-2.5">
                <div className="flex items-start gap-2.5">
                  <span className="font-semibold text-slate-900 shrink-0">Students:</span>
                  <span className="leading-relaxed">
                    Sign in using the Google email registered with your internship program.
                  </span>
                </div>
                <div className="flex items-start gap-2.5 pt-2.5 border-t border-slate-200/70">
                  <span className="font-semibold text-slate-900 shrink-0 inline-flex items-center gap-1">
                    <ShieldCheck className="w-3.5 h-3.5 text-indigo-700" />
                    Mentors:
                  </span>
                  <span className="leading-relaxed">
                    Mentor access is granted through an authorized administrator invitation.
                  </span>
                </div>
              </div>
            </div>
          </Card>
        </section>
      </div>
    </div>
  );
};

