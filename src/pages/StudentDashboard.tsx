import React, { useEffect, useState } from 'react';
import {
  Percent,
  CheckCircle2,
  XCircle,
  BookOpen,
  Clock,
  ArrowRight,
  KeyRound,
} from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import {
  AlertBanner,
  Button,
  Card,
  EmptyState,
  StatusTag,
  TableSkeleton,
} from '../components/ui.tsx';

interface StudentDashboardProps {
  onNavigate: (path: string) => void;
}

export const StudentDashboard: React.FC<StudentDashboardProps> = ({ onNavigate }) => {
  const { user, refreshSession } = useAuth();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [inviteCode, setInviteCode] = useState('');
  const [redeeming, setRedeeming] = useState(false);
  const [redeemMsg, setRedeemMsg] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        setLoading(true);
        const res = await apiRequest('/api/dashboard/student');
        if (active) setData(res);
      } catch (err: any) {
        if (active) setError(err?.message || 'Failed to load dashboard.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const handleRedeemInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteCode.trim()) return;
    setRedeeming(true);
    setRedeemMsg(null);
    try {
      await apiRequest('/api/mentor-invites/redeem', {
        method: 'POST',
        body: JSON.stringify({ code: inviteCode.trim() }),
      });
      await refreshSession();
      setRedeemMsg({ type: 'success', text: 'Mentor access activated.' });
    } catch (err: any) {
      setRedeemMsg({ type: 'error', text: err?.message || 'Invalid invitation code.' });
    } finally {
      setRedeeming(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <Card className="p-6 animate-pulse">
          <div className="h-5 bg-slate-200 rounded w-1/3" />
          <div className="h-4 bg-slate-100 rounded w-1/2 mt-2" />
        </Card>
        <Card>
          <TableSkeleton rows={4} />
        </Card>
      </div>
    );
  }

  if (error) {
    return <AlertBanner type="error" message={error} />;
  }

  if (!data?.linked) {
    return (
      <div className="max-w-2xl mx-auto space-y-6">
        <Card className="p-8">
          <h2 className="text-lg font-semibold text-slate-900">
            Welcome, {user?.fullName}
          </h2>
          <p className="text-sm text-slate-600 mt-2 leading-relaxed">
            Your Google account (<span className="font-mono-num text-slate-800">{user?.email}</span>)
            is signed in, but it has not been linked to an internship student roster yet.
            Please ask your internship mentor to register your email address in the Student
            Management directory.
          </p>
        </Card>

        <Card className="p-6">
          <div className="flex items-start gap-3">
            <KeyRound className="w-5 h-5 text-indigo-700 mt-0.5 shrink-0" />
            <div className="flex-1">
              <h3 className="text-sm font-semibold text-slate-900">
                Have a Mentor Invitation Code?
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                If an administrator sent you a mentor invitation code, enter it below.
              </p>
              {redeemMsg && (
                <div className="mt-3">
                  <AlertBanner type={redeemMsg.type} message={redeemMsg.text} />
                </div>
              )}
              <form onSubmit={handleRedeemInvite} className="mt-4 flex flex-wrap gap-3">
                <input
                  type="text"
                  value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value)}
                  placeholder="Enter invitation code (e.g. IT-...)"
                  className="flex-1 min-w-[200px] px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600"
                />
                <Button type="submit" disabled={redeeming || !inviteCode.trim()}>
                  {redeeming ? 'Verifying...' : 'Activate Mentor Access'}
                </Button>
              </form>
            </div>
          </div>
        </Card>
      </div>
    );
  }

  const profile = data.studentProfile;
  const summary = data.summary || {};
  const counts = data.assignmentCounts || {};
  const recentAttendance = data.recentAttendance || [];
  const upcomingSessions = data.upcomingSessions || [];
  const upcomingDeadlines = data.upcomingDeadlines || [];
  const assignments = data.assignments || [];

  return (
    <div className="space-y-6">
      {/* Welcome Banner */}
      <Card className="p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Welcome back, {profile.fullName}
          </h2>
          <p className="text-xs text-slate-500 mt-1 font-mono-num">
            {profile.studentCode}
            {profile.batch ? ` · ${profile.batch}` : ''}
            {` · Started ${profile.startDate}`}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <Button variant="outline" onClick={() => onNavigate('/attendance/history')}>
            Attendance History
          </Button>
          <Button variant="primary" onClick={() => onNavigate('/assignments')}>
            View Assignments
          </Button>
        </div>
      </Card>

      {/* Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <Card className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Attendance Percentage</span>
            <Percent className="w-4 h-4 text-indigo-700" />
          </div>
          <div className="mt-2 text-2xl font-semibold text-slate-900 font-mono-num">
            {summary.attendancePercentage ?? 0}%
          </div>
          <p className="text-xs text-slate-500 mt-1">
            {summary.eligibleSessions ?? 0} eligible sessions
          </p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Present Sessions</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="mt-2 text-2xl font-semibold text-emerald-700 font-mono-num">
            {summary.presentCount ?? 0}
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Attended training sessions
          </p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Absent Sessions</span>
            <XCircle className="w-4 h-4 text-red-600" />
          </div>
          <div className="mt-2 text-2xl font-semibold text-red-700 font-mono-num">
            {summary.absentCount ?? 0}
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Recorded missed sessions
          </p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Available Assignments</span>
            <BookOpen className="w-4 h-4 text-indigo-700" />
          </div>
          <div className="mt-2 text-2xl font-semibold text-slate-900 font-mono-num">
            {counts.available ?? 0}
          </div>
          <p className="text-xs text-slate-500 mt-1">Total assigned to you</p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Pending Assignments</span>
            <Clock className="w-4 h-4 text-orange-600" />
          </div>
          <div className="mt-2 text-2xl font-semibold text-orange-700 font-mono-num">
            {counts.pending ?? 0}
          </div>
          <p className="text-xs text-slate-500 mt-1">Awaiting your submission</p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Submitted Assignments</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="mt-2 text-2xl font-semibold text-slate-900 font-mono-num">
            {counts.submitted ?? 0}
          </div>
          <p className="text-xs text-slate-500 mt-1">Turned in or reviewed</p>
        </Card>
      </div>

      {/* Recent Attendance + Upcoming Deadlines */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">
              Recent Attendance History
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('/attendance/history')}
              className="text-xs font-medium text-indigo-700 hover:text-indigo-800 inline-flex items-center gap-1"
            >
              Full History
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          {recentAttendance.length === 0 ? (
            <EmptyState
              title="No attendance records yet"
              description="Your daily session attendance will appear here once your mentor records sessions."
            />
          ) : (
            <div className="divide-y divide-slate-100">
              {recentAttendance.map((r: any) => (
                <div
                  key={r.id}
                  className="px-5 py-3 flex items-center justify-between gap-4"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 truncate">
                      {r.sessionTitle}
                    </p>
                    <p className="text-xs text-slate-500 font-mono-num">
                      {r.sessionDate}
                      {r.startTime
                        ? ` · ${r.startTime}${r.endTime ? `–${r.endTime}` : ''}`
                        : ''}
                      {r.remark ? ` · ${r.remark}` : ''}
                    </p>
                  </div>
                  <StatusTag status={r.status} />
                </div>
              ))}
            </div>
          )}
          {upcomingSessions.length > 0 && (
            <div className="border-t border-slate-200 px-5 py-3 bg-slate-50/70">
              <p className="text-xs font-semibold text-slate-700 mb-2">
                Upcoming Assigned Sessions
              </p>
              <div className="space-y-1.5">
                {upcomingSessions.map((s: any) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => onNavigate(`/sessions/${s.id}`)}
                    className="w-full text-left flex items-center justify-between text-xs hover:text-indigo-700"
                  >
                    <span className="font-medium text-slate-800 truncate">{s.title}</span>
                    <span className="font-mono-num text-slate-500 shrink-0 ml-2">
                      {s.sessionDate}
                      {s.startTime ? ` · ${s.startTime}` : ''}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </Card>

        <Card className="overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">
              Upcoming Deadlines & Assignments
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('/assignments')}
              className="text-xs font-medium text-indigo-700 hover:text-indigo-800 inline-flex items-center gap-1"
            >
              All Assignments
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          {(upcomingDeadlines.length > 0 ? upcomingDeadlines : assignments).length === 0 ? (
            <EmptyState
              title="No assignments posted"
              description="New assignments from your mentor will show up here."
            />
          ) : (
            <div className="divide-y divide-slate-100">
              {(upcomingDeadlines.length > 0 ? upcomingDeadlines : assignments).map(
                (a: any) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => onNavigate(`/assignments/${a.id}`)}
                    className="w-full text-left px-5 py-3 flex items-center justify-between gap-4 hover:bg-slate-50 transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 truncate">
                        {a.title}
                      </p>
                      <p className="text-xs text-slate-500 font-mono-num">
                        Due {new Date(a.deadline).toLocaleString()}
                      </p>
                    </div>
                    <StatusTag status={a.effectiveStatus} />
                  </button>
                )
              )}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
};
