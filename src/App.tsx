import React, { useEffect, useState } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';
import { Layout } from './components/Layout.tsx';
import { LoginPage } from './pages/LoginPage.tsx';
import { MentorDashboard } from './pages/MentorDashboard.tsx';
import { StudentDashboard } from './pages/StudentDashboard.tsx';
import { StudentsPage } from './pages/StudentsPage.tsx';
import { StudentProfilePage } from './pages/StudentProfilePage.tsx';
import { MarkAttendancePage } from './pages/MarkAttendancePage.tsx';
import { AbsentStudentsPage } from './pages/AbsentStudentsPage.tsx';
import { AttendanceHistoryPage } from './pages/AttendanceHistoryPage.tsx';
import { AssignmentsPage } from './pages/AssignmentsPage.tsx';
import { AssignmentDetailsPage } from './pages/AssignmentDetailsPage.tsx';
import { SubmissionsPage } from './pages/SubmissionsPage.tsx';
import { ReportsPage } from './pages/ReportsPage.tsx';
import { SettingsPage } from './pages/SettingsPage.tsx';
import { SessionsPage } from './pages/SessionsPage.tsx';
import { SessionDetailsPage } from './pages/SessionDetailsPage.tsx';

function getCurrentRoute(): string {
  return window.location.pathname + window.location.search;
}

const PortalRouter: React.FC = () => {
  const { firebaseUser, user, loading } = useAuth();
  const [route, setRoute] = useState<string>(getCurrentRoute);

  useEffect(() => {
    const onPopState = () => setRoute(getCurrentRoute());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigate = (path: string) => {
    if (path === route) return;
    window.history.pushState({}, '', path);
    setRoute(path);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-indigo-700 text-white flex items-center justify-center font-display text-xs font-semibold animate-pulse">
            IT
          </div>
          <p className="text-sm text-slate-500">Loading InternTrack...</p>
        </div>
      </div>
    );
  }

  if (!firebaseUser || !user) {
    return <LoginPage />;
  }

  const [pathname, searchStr = ''] = route.split('?');
  const searchParams = new URLSearchParams(searchStr);
  const isMentor = user.role === 'mentor';

  // Route matching across all 13 portal pages
  let pageTitle = 'Dashboard';
  let pageSubtitle = isMentor
    ? 'Daily attendance overview and internship operations'
    : 'Your personal attendance and assignment overview';
  let content: React.ReactNode = null;

  const studentProfileMatch = pathname.match(/^\/students\/(\d+)$/);
  const sessionDetailMatch = pathname.match(/^\/sessions\/(\d+)$/);
  const assignmentDetailMatch = pathname.match(/^\/assignments\/(\d+)$/);

  if (pathname === '/' || pathname === '/login' || pathname === '/dashboard') {
    pageTitle = isMentor ? 'Mentor Dashboard' : 'Student Dashboard';
    content = isMentor ? (
      <MentorDashboard onNavigate={navigate} />
    ) : (
      <StudentDashboard onNavigate={navigate} />
    );
  } else if (pathname === '/students' && isMentor) {
    pageTitle = 'Student Management';
    pageSubtitle = 'Manage internship roster, batches, and active status';
    content = <StudentsPage onNavigate={navigate} />;
  } else if (studentProfileMatch) {
    pageTitle = 'Student Profile';
    pageSubtitle = 'Individual internship record and attendance breakdown';
    content = (
      <StudentProfilePage
        studentId={Number(studentProfileMatch[1])}
        onNavigate={navigate}
      />
    );
  } else if (pathname === '/sessions' && isMentor) {
    pageTitle = 'Session Management';
    pageSubtitle = 'Create and manage training, yoga, workshop, and daily sessions';
    content = (
      <SessionsPage
        onNavigate={navigate}
        openCreateInitially={searchParams.get('create') === '1'}
      />
    );
  } else if (sessionDetailMatch) {
    pageTitle = 'Session Details';
    pageSubtitle = 'Session summary, participant roster, and attendance marking';
    content = (
      <SessionDetailsPage
        sessionId={Number(sessionDetailMatch[1])}
        onNavigate={navigate}
      />
    );
  } else if (pathname === '/attendance/mark' && isMentor) {
    pageTitle = 'Mark Attendance';
    pageSubtitle = 'Select a session and record Present or Absent statuses';
    const qSessionId = searchParams.get('sessionId');
    content = (
      <MarkAttendancePage
        onNavigate={navigate}
        initialSessionId={qSessionId ? Number(qSessionId) : null}
      />
    );
  } else if (pathname === '/attendance/absent' && isMentor) {
    pageTitle = 'Absent Students';
    pageSubtitle = 'Track absences, remarks, and frequent absence alerts';
    content = <AbsentStudentsPage onNavigate={navigate} />;
  } else if (pathname === '/attendance/history') {
    pageTitle = 'Attendance History';
    pageSubtitle = 'Monthly calendar and date-wise session attendance';
    const qSid = searchParams.get('studentId');
    content = (
      <AttendanceHistoryPage
        initialStudentId={qSid ? Number(qSid) : null}
      />
    );
  } else if (pathname === '/assignments') {
    pageTitle = 'Assignments';
    pageSubtitle = isMentor
      ? 'Create assignments and monitor student completion'
      : 'View instructions and turn in your work';
    content = (
      <AssignmentsPage
        onNavigate={navigate}
        openCreateInitially={searchParams.get('create') === '1'}
      />
    );
  } else if (assignmentDetailMatch) {
    pageTitle = 'Assignment Details';
    pageSubtitle = 'Instructions, reference files, and submission status';
    content = (
      <AssignmentDetailsPage
        assignmentId={Number(assignmentDetailMatch[1])}
        onNavigate={navigate}
      />
    );
  } else if (pathname === '/submissions' && isMentor) {
    pageTitle = 'Assignment Submissions';
    pageSubtitle = 'Download student work and write review feedback';
    content = <SubmissionsPage onNavigate={navigate} />;
  } else if (pathname === '/reports' && isMentor) {
    pageTitle = 'Attendance Reports';
    pageSubtitle = 'Daily, monthly, student-wise, and CSV exports';
    content = <ReportsPage />;
  } else if (pathname === '/settings') {
    pageTitle = 'Profile & Settings';
    pageSubtitle = isMentor
      ? 'Account profile, attendance policy, and mentor invitations'
      : 'Account profile and preferences';
    content = <SettingsPage />;
  } else {
    // Fallback to appropriate dashboard
    pageTitle = isMentor ? 'Mentor Dashboard' : 'Student Dashboard';
    content = isMentor ? (
      <MentorDashboard onNavigate={navigate} />
    ) : (
      <StudentDashboard onNavigate={navigate} />
    );
  }

  return (
    <Layout
      currentPath={pathname}
      onNavigate={navigate}
      pageTitle={pageTitle}
      pageSubtitle={pageSubtitle}
    >
      {content}
    </Layout>
  );
};

export default function App() {
  return (
    <AuthProvider>
      <PortalRouter />
    </AuthProvider>
  );
}
