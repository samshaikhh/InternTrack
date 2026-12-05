import { pool } from './index.ts';

const REQUIRED_TABLES = [
  'users',
  'student_profiles',
  'portal_settings',
  'attendance_sessions',
  'session_participants',
  'attendance_records',
  'attendance_audit_logs',
  'assignments',
  'assignment_targets',
  'assignment_submissions',
  'notifications',
  'mentor_invitations',
] as const;

export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  uid TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  avatar_url TEXT,
  role TEXT NOT NULL DEFAULT 'student',
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS student_profiles (
  id SERIAL PRIMARY KEY,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  student_code TEXT NOT NULL UNIQUE,
  batch TEXT,
  start_date TEXT NOT NULL,
  contact_number TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS student_profiles_user_id_uidx ON student_profiles (user_id);
CREATE INDEX IF NOT EXISTS student_profiles_active_idx ON student_profiles (is_active);

CREATE TABLE IF NOT EXISTS portal_settings (
  id SERIAL PRIMARY KEY,
  frequent_absence_threshold INTEGER NOT NULL DEFAULT 3,
  session_default_title TEXT NOT NULL DEFAULT 'Daily Training Session',
  updated_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS attendance_sessions (
  id SERIAL PRIMARY KEY,
  session_date TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT 'Daily Training Session',
  start_time TEXT,
  end_time TEXT,
  assign_to_all BOOLEAN NOT NULL DEFAULT TRUE,
  is_excluded BOOLEAN NOT NULL DEFAULT FALSE,
  notes TEXT,
  created_by_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);
ALTER TABLE attendance_sessions ADD COLUMN IF NOT EXISTS start_time TEXT;
ALTER TABLE attendance_sessions ADD COLUMN IF NOT EXISTS end_time TEXT;
ALTER TABLE attendance_sessions ADD COLUMN IF NOT EXISTS assign_to_all BOOLEAN NOT NULL DEFAULT TRUE;
DROP INDEX IF EXISTS attendance_sessions_date_uidx;
CREATE INDEX IF NOT EXISTS attendance_sessions_date_idx ON attendance_sessions (session_date);

CREATE TABLE IF NOT EXISTS session_participants (
  id SERIAL PRIMARY KEY,
  session_id INTEGER NOT NULL REFERENCES attendance_sessions(id) ON DELETE CASCADE,
  student_id INTEGER NOT NULL REFERENCES student_profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS session_participant_uidx ON session_participants (session_id, student_id);
CREATE INDEX IF NOT EXISTS session_participants_student_idx ON session_participants (student_id);

CREATE TABLE IF NOT EXISTS attendance_records (
  id SERIAL PRIMARY KEY,
  session_id INTEGER NOT NULL REFERENCES attendance_sessions(id) ON DELETE CASCADE,
  student_id INTEGER NOT NULL REFERENCES student_profiles(id) ON DELETE CASCADE,
  status TEXT NOT NULL,
  remark TEXT,
  marked_by_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
  CONSTRAINT attendance_records_status_check CHECK (status IN ('present', 'absent'))
);
CREATE UNIQUE INDEX IF NOT EXISTS attendance_session_student_uidx ON attendance_records (session_id, student_id);
CREATE INDEX IF NOT EXISTS attendance_records_student_idx ON attendance_records (student_id);
CREATE INDEX IF NOT EXISTS attendance_records_status_idx ON attendance_records (status);

CREATE TABLE IF NOT EXISTS attendance_audit_logs (
  id SERIAL PRIMARY KEY,
  session_id INTEGER NOT NULL REFERENCES attendance_sessions(id) ON DELETE CASCADE,
  student_id INTEGER NOT NULL REFERENCES student_profiles(id) ON DELETE CASCADE,
  previous_status TEXT,
  new_status TEXT NOT NULL,
  previous_remark TEXT,
  new_remark TEXT,
  changed_by_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS attendance_audit_session_idx ON attendance_audit_logs (session_id);
CREATE INDEX IF NOT EXISTS attendance_audit_student_idx ON attendance_audit_logs (student_id);

CREATE TABLE IF NOT EXISTS assignments (
  id SERIAL PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  deadline TIMESTAMP NOT NULL,
  assign_to_all BOOLEAN NOT NULL DEFAULT TRUE,
  allow_resubmission BOOLEAN NOT NULL DEFAULT TRUE,
  reference_file_name TEXT,
  reference_file_path TEXT,
  reference_file_mime TEXT,
  reference_file_size INTEGER,
  created_by_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS assignments_deadline_idx ON assignments (deadline);

CREATE TABLE IF NOT EXISTS assignment_targets (
  id SERIAL PRIMARY KEY,
  assignment_id INTEGER NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
  student_id INTEGER NOT NULL REFERENCES student_profiles(id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS assignment_target_uidx ON assignment_targets (assignment_id, student_id);

CREATE TABLE IF NOT EXISTS assignment_submissions (
  id SERIAL PRIMARY KEY,
  assignment_id INTEGER NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
  student_id INTEGER NOT NULL REFERENCES student_profiles(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'submitted',
  submission_type TEXT NOT NULL DEFAULT 'file',
  file_name TEXT,
  file_path TEXT,
  file_mime TEXT,
  file_size INTEGER,
  link_url TEXT,
  student_notes TEXT,
  mentor_feedback TEXT,
  reviewed_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMP,
  submitted_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS submission_assignment_student_uidx ON assignment_submissions (assignment_id, student_id);
CREATE INDEX IF NOT EXISTS submission_student_idx ON assignment_submissions (student_id);
CREATE INDEX IF NOT EXISTS submission_status_idx ON assignment_submissions (status);

CREATE TABLE IF NOT EXISTS notifications (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  related_entity_type TEXT,
  related_entity_id INTEGER,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS notifications_user_read_idx ON notifications (user_id, is_read);

CREATE TABLE IF NOT EXISTS mentor_invitations (
  id SERIAL PRIMARY KEY,
  email TEXT,
  code_hash TEXT NOT NULL,
  invited_by_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  used_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  used_at TIMESTAMP,
  expires_at TIMESTAMP NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

INSERT INTO portal_settings (frequent_absence_threshold, session_default_title)
SELECT 3, 'Daily Training Session'
WHERE NOT EXISTS (SELECT 1 FROM portal_settings);

DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'users',
    'student_profiles',
    'portal_settings',
    'attendance_sessions',
    'session_participants',
    'attendance_records',
    'attendance_audit_logs',
    'assignments',
    'assignment_targets',
    'assignment_submissions',
    'notifications',
    'mentor_invitations'
  ]
  LOOP
    BEGIN
      EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
    EXCEPTION WHEN insufficient_privilege THEN
      NULL;
    END;
  END LOOP;
END $$;
`;

let schemaReadyPromise: Promise<void> | null = null;

async function verifyAndCreateSchema(): Promise<void> {
  const tableCheck = await pool.query<{ table_count: string; session_cols: string }>(
    `SELECT
       (SELECT COUNT(*)::text
        FROM information_schema.tables
        WHERE table_schema = 'public'
          AND table_name = ANY($1::text[])) AS table_count,
       (SELECT COUNT(*)::text
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'attendance_sessions'
          AND column_name = ANY($2::text[])) AS session_cols`,
    [REQUIRED_TABLES, ['start_time', 'end_time', 'assign_to_all']]
  );

  const tableCount = Number(tableCheck.rows[0]?.table_count || 0);
  const sessionCols = Number(tableCheck.rows[0]?.session_cols || 0);

  if (tableCount === REQUIRED_TABLES.length && sessionCols === 3) {
    return;
  }

  await pool.query(SCHEMA_SQL);
  console.log('PostgreSQL schema verified and initialized.');
}

export async function ensureDatabaseInitialized(): Promise<void> {
  if (!process.env.SQL_HOST || !process.env.SQL_DB_NAME || !process.env.SQL_USER) {
    throw new Error(
      'Database environment variables (SQL_HOST, SQL_DB_NAME, SQL_USER) are not configured.'
    );
  }

  if (!schemaReadyPromise) {
    schemaReadyPromise = verifyAndCreateSchema().catch((err) => {
      schemaReadyPromise = null;
      throw err;
    });
  }

  return schemaReadyPromise;
}
