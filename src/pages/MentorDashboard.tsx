import React, { useEffect, useState } from 'react';
import {
  CalendarCheck,
  CalendarClock,
  Plus,
  Users,
  UserCheck,
  UserX,
  Percent,
  FileWarning,
  ArrowRight,
  ClipboardList,
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from 'recharts';
import { apiRequest } from '../lib/api.ts';
import {
  AlertBanner,
  Button,
  Card,
  EmptyState,
  StatusTag,
  TableSkeleton,
} from '../components/ui.tsx';

interface MentorDashboardProps {
  onNavigate: (path: string) => void;
}

export const MentorDashboard: React.FC<MentorDashboardProps> = ({ onNavigate }) => {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        setLoading(true);
        const res = await apiRequest('/api/dashboard/mentor');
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

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          {Array.from({ length: 5 }).map((_, idx) => (
            <Card key={idx} className="p-5 animate-pulse">
              <div className="h-3.5 bg-slate-200 rounded w-1/2" />
              <div className="h-7 bg-slate-200 rounded w-1/3 mt-3" />
            </Card>
          ))}
        </div>
        <Card>
          <TableSkeleton rows={4} />
        </Card>
      </div>
    );
  }

  if (error) {
    return <AlertBanner type="error" message={error} />;
  }

  const kpis = data?.kpis || {};
  const today = data?.todayOverview || {};
  const upcomingSessions = data?.upcomingSessions || [];
  const recentlyCompletedSessions = data?.recentlyCompletedSessions || [];
  const recentlyAbsent = data?.recentlyAbsent || [];
  const recentSubmissions = data?.recentSubmissions || [];
  const chartData = data?.chartData || [];

  const statCards = [
    {
      label: 'Total Students',
      value: kpis.totalStudents ?? 0,
      sub: `${kpis.activeStudents ?? 0} active`,
      icon: <Users className="w-4 h-4 text-indigo-700" />,
    },
    {
      label: 'Present Students',
      value: kpis.presentToday ?? 0,
      sub: today.hasSession ? today.sessionDate : 'Not marked yet',
      icon: <UserCheck className="w-4 h-4 text-emerald-600" />,
      accent: 'text-emerald-700',
    },
    {
      label: 'Absent Students',
      value: kpis.absentToday ?? 0,
      sub: today.hasSession ? 'Recorded today' : 'Pending roll call',
      icon: <UserX className="w-4 h-4 text-red-600" />,
      accent: 'text-red-700',
    },
    {
      label: 'Attendance Percentage',
      value: `${kpis.overallAttendancePct ?? 0}%`,
      sub: 'Eligible sessions average',
      icon: <Percent className="w-4 h-4 text-indigo-700" />,
    },
    {
      label: 'Pending Submissions',
      value: kpis.pendingSubmissions ?? 0,
      sub: `Across ${kpis.totalAssignments ?? 0} assignments`,
      icon: <FileWarning className="w-4 h-4 text-slate-600" />,
    },
  ];

  const sessionKpis = [
    {
      label: 'Total Sessions',
      value: kpis.totalSessions ?? 0,
      sub: 'All created training sessions',
      icon: <CalendarClock className="w-4 h-4 text-indigo-700" />,
    },
    {
      label: 'Sessions Today',
      value: kpis.sessionsToday ?? 0,
      sub: today.sessionDate,
      icon: <CalendarCheck className="w-4 h-4 text-indigo-700" />,
    },
    {
      label: 'Total Attendance Records',
      value: kpis.totalAttendanceRecords ?? 0,
      sub: 'Logged across all sessions',
      icon: <ClipboardList className="w-4 h-4 text-slate-600" />,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Quick Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 bg-white border border-slate-200 rounded-xl px-5 py-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Session Operations · {today.sessionDate}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {today.hasSession
              ? `${today.title} — ${today.present} present, ${today.absent} absent`
              : 'No attendance session has been scheduled or recorded for today yet.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            variant="outline"
            onClick={() => onNavigate('/sessions?create=1')}
          >
            <Plus className="w-4 h-4" />
            Create Session
          </Button>
          <Button
            variant="outline"
            onClick={() => onNavigate('/assignments?create=1')}
          >
            <Plus className="w-4 h-4" />
            Create Assignment
          </Button>
          <Button
            variant="primary"
            onClick={() => onNavigate('/attendance/mark')}
          >
            <CalendarCheck className="w-4 h-4" />
            Mark Attendance
          </Button>
        </div>
      </div>

      {/* Attendance KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        {statCards.map((item) => (
          <Card key={item.label} className="p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500">{item.label}</span>
              {item.icon}
            </div>
            <div
              className={`mt-2 text-2xl font-semibold tabular-nums font-mono-num ${
                item.accent || 'text-slate-900'
              }`}
            >
              {item.value}
            </div>
            <p className="text-xs text-slate-500 mt-1">{item.sub}</p>
          </Card>
        ))}
      </div>

      {/* Session KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {sessionKpis.map((item) => (
          <Card key={item.label} className="p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500">{item.label}</span>
              {item.icon}
            </div>
            <div className="mt-2 text-2xl font-semibold text-slate-900 tabular-nums font-mono-num">
              {item.value}
            </div>
            <p className="text-xs text-slate-500 mt-1">{item.sub}</p>
          </Card>
        ))}
      </div>

      {/* Upcoming Sessions & Recently Completed Sessions */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Upcoming Sessions
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Scheduled sessions awaiting roll call
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('/sessions')}
              className="text-xs font-medium text-indigo-700 hover:text-indigo-800 inline-flex items-center gap-1"
            >
              Manage Sessions
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          {upcomingSessions.length === 0 ? (
            <EmptyState
              title="No upcoming sessions"
              description="Create a training, yoga, or workshop session to schedule attendance."
              action={
                <Button size="sm" onClick={() => onNavigate('/sessions?create=1')}>
                  Create Session
                </Button>
              }
            />
          ) : (
            <div className="divide-y divide-slate-100">
              {upcomingSessions.map((s: any) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => onNavigate(`/sessions/${s.id}`)}
                  className="w-full text-left px-5 py-3 flex items-center justify-between gap-4 hover:bg-slate-50 transition-colors"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 truncate">
                      {s.title}
                    </p>
                    <p className="text-xs text-slate-500 font-mono-num">
                      {s.sessionDate}
                      {s.startTime
                        ? ` · ${s.startTime}${s.endTime ? `–${s.endTime}` : ''}`
                        : ''}
                      {` · ${s.totalAssigned} assigned`}
                    </p>
                  </div>
                  <StatusTag status="upcoming" />
                </button>
              ))}
            </div>
          )}
        </Card>

        <Card className="overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Recently Completed Sessions
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Latest sessions with attendance summaries
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('/reports')}
              className="text-xs font-medium text-indigo-700 hover:text-indigo-800 inline-flex items-center gap-1"
            >
              Session Reports
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          {recentlyCompletedSessions.length === 0 ? (
            <EmptyState
              title="No completed sessions yet"
              description="Completed sessions and their attendance percentages will appear here."
            />
          ) : (
            <div className="divide-y divide-slate-100">
              {recentlyCompletedSessions.map((s: any) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => onNavigate(`/sessions/${s.id}`)}
                  className="w-full text-left px-5 py-3 flex items-center justify-between gap-4 hover:bg-slate-50 transition-colors"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 truncate">
                      {s.title}
                    </p>
                    <p className="text-xs text-slate-500 font-mono-num">
                      {s.sessionDate} · {s.presentCount} present, {s.absentCount} absent
                    </p>
                  </div>
                  <span className="text-xs font-semibold font-mono-num text-indigo-700 shrink-0">
                    {s.markedCount > 0 ? `${s.attendancePercentage}%` : 'Unmarked'}
                  </span>
                </button>
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* Today's Overview & Attendance Trend */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Card className="lg:col-span-5 p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                Today&apos;s Attendance Overview
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('/attendance/mark')}
                className="text-xs font-medium text-indigo-700 hover:text-indigo-800 inline-flex items-center gap-1"
              >
                Open Roll Call
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              {today.sessionDate} · {today.title}
            </p>
          </div>

          <div className="mt-6 space-y-3">
            {[
              { label: 'Present', count: today.present || 0, bar: 'bg-emerald-500', text: 'text-emerald-700' },
              { label: 'Absent', count: today.absent || 0, bar: 'bg-red-500', text: 'text-red-700' },
              { label: 'Unmarked', count: today.unmarked || 0, bar: 'bg-slate-300', text: 'text-slate-600' },
            ].map((row) => {
              const total = Math.max(1, today.assignedTotal || kpis.activeStudents || 1);
              const pct = Math.min(100, Math.round((row.count / total) * 100));
              return (
                <div key={row.label}>
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className={`font-medium ${row.text}`}>{row.label}</span>
                    <span className="font-mono-num text-slate-700">
                      {row.count} / {today.assignedTotal || kpis.activeStudents || 0} ({pct}%)
                    </span>
                  </div>
                  <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full ${row.bar} transition-all duration-200`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </Card>

        <Card className="lg:col-span-7 p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Recent Sessions Breakdown
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Present and absent counts across recent eligible sessions
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('/reports')}
              className="text-xs font-medium text-indigo-700 hover:text-indigo-800 inline-flex items-center gap-1"
            >
              View Reports
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {chartData.length === 0 ? (
            <EmptyState
              title="No attendance sessions recorded yet"
              description="Mark your first training session to see session-wise attendance trends here."
              action={
                <Button size="sm" onClick={() => onNavigate('/attendance/mark')}>
                  Mark First Session
                </Button>
              }
            />
          ) : (
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748b' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                  <Tooltip
                    contentStyle={{
                      borderRadius: '8px',
                      border: '1px solid #e2e8f0',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="present" name="Present" stackId="a" fill="#16a34a" />
                  <Bar dataKey="absent" name="Absent" stackId="a" fill="#dc2626" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>
      </div>

      {/* Recently Absent & Recent Submissions */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Recently Absent Students
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Latest recorded absences across sessions
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('/attendance/absent')}
              className="text-xs font-medium text-indigo-700 hover:text-indigo-800"
            >
              View All
            </button>
          </div>
          {recentlyAbsent.length === 0 ? (
            <EmptyState
              title="No recent absences"
              description="Students marked absent during roll call will appear here automatically."
            />
          ) : (
            <div className="divide-y divide-slate-100">
              {recentlyAbsent.map((item: any) => (
                <div
                  key={item.recordId}
                  className="px-5 py-3 flex items-center justify-between gap-4 hover:bg-slate-50"
                >
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => onNavigate(`/students/${item.studentId}`)}
                      className="text-sm font-medium text-slate-900 hover:text-indigo-700 truncate block"
                    >
                      {item.studentName}
                    </button>
                    <p className="text-xs text-slate-500 truncate">
                      {item.sessionDate} · {item.sessionTitle}
                      {item.remark ? ` · ${item.remark}` : ''}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <span
                      className={`text-xs font-medium font-mono-num ${
                        item.isFrequentAbsentee ? 'text-red-700 font-semibold' : 'text-slate-600'
                      }`}
                    >
                      {item.totalAbsences} total
                    </span>
                    {item.isFrequentAbsentee && (
                      <p className="text-[11px] text-red-600">Frequent</p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Recent Assignment Submissions
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Latest files and links turned in by interns
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('/submissions')}
              className="text-xs font-medium text-indigo-700 hover:text-indigo-800"
            >
              Review All
            </button>
          </div>
          {recentSubmissions.length === 0 ? (
            <EmptyState
              title="No submissions yet"
              description="Student assignment uploads will appear here for review."
            />
          ) : (
            <div className="divide-y divide-slate-100">
              {recentSubmissions.map((sub: any) => (
                <div
                  key={sub.id}
                  className="px-5 py-3 flex items-center justify-between gap-4 hover:bg-slate-50"
                >
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => onNavigate(`/assignments/${sub.assignmentId}`)}
                      className="text-sm font-medium text-slate-900 hover:text-indigo-700 truncate block"
                    >
                      {sub.assignmentTitle}
                    </button>
                    <p className="text-xs text-slate-500 truncate">
                      {sub.studentName} · {new Date(sub.submittedAt).toLocaleDateString()}
                    </p>
                  </div>
                  <StatusTag status={sub.status} />
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
};
