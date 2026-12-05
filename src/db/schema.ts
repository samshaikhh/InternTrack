import {
  pgTable,
  serial,
  text,
  integer,
  boolean,
  timestamp,
  uniqueIndex,
  index,
  check,
} from 'drizzle-orm/pg-core';
import { relations, sql } from 'drizzle-orm';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull().unique(),
  fullName: text('full_name').notNull(),
  avatarUrl: text('avatar_url'),
  role: text('role').notNull().default('student'), // 'mentor' | 'student'
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const studentProfiles = pgTable(
  'student_profiles',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
    fullName: text('full_name').notNull(),
    email: text('email').notNull().unique(),
    studentCode: text('student_code').notNull().unique(),
    batch: text('batch'),
    startDate: text('start_date').notNull(), // YYYY-MM-DD
    contactNumber: text('contact_number'),
    isActive: boolean('is_active').notNull().default(true),
    createdByUserId: integer('created_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('student_profiles_user_id_uidx').on(table.userId),
    index('student_profiles_active_idx').on(table.isActive),
  ]
);

export const portalSettings = pgTable('portal_settings', {
  id: serial('id').primaryKey(),
  frequentAbsenceThreshold: integer('frequent_absence_threshold').notNull().default(3),
  sessionDefaultTitle: text('session_default_title').notNull().default('Daily Training Session'),
  updatedByUserId: integer('updated_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const attendanceSessions = pgTable(
  'attendance_sessions',
  {
    id: serial('id').primaryKey(),
    sessionDate: text('session_date').notNull(), // YYYY-MM-DD (multiple sessions allowed per date)
    title: text('title').notNull().default('Daily Training Session'),
    startTime: text('start_time'), // HH:MM (optional)
    endTime: text('end_time'), // HH:MM (optional)
    assignToAll: boolean('assign_to_all').notNull().default(true),
    isExcluded: boolean('is_excluded').notNull().default(false),
    notes: text('notes'),
    createdByUserId: integer('created_by_user_id')
      .references(() => users.id, { onDelete: 'restrict' })
      .notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('attendance_sessions_date_idx').on(table.sessionDate)]
);

export const sessionParticipants = pgTable(
  'session_participants',
  {
    id: serial('id').primaryKey(),
    sessionId: integer('session_id')
      .references(() => attendanceSessions.id, { onDelete: 'cascade' })
      .notNull(),
    studentId: integer('student_id')
      .references(() => studentProfiles.id, { onDelete: 'cascade' })
      .notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('session_participant_uidx').on(table.sessionId, table.studentId),
    index('session_participants_student_idx').on(table.studentId),
  ]
);

export const attendanceRecords = pgTable(
  'attendance_records',
  {
    id: serial('id').primaryKey(),
    sessionId: integer('session_id')
      .references(() => attendanceSessions.id, { onDelete: 'cascade' })
      .notNull(),
    studentId: integer('student_id')
      .references(() => studentProfiles.id, { onDelete: 'cascade' })
      .notNull(),
    status: text('status').notNull(), // 'present' | 'absent'
    remark: text('remark'),
    markedByUserId: integer('marked_by_user_id')
      .references(() => users.id, { onDelete: 'restrict' })
      .notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('attendance_session_student_uidx').on(table.sessionId, table.studentId),
    index('attendance_records_student_idx').on(table.studentId),
    index('attendance_records_status_idx').on(table.status),
    check(
      'attendance_records_status_check',
      sql`${table.status} IN ('present', 'absent')`
    ),
  ]
);

export const attendanceAuditLogs = pgTable(
  'attendance_audit_logs',
  {
    id: serial('id').primaryKey(),
    sessionId: integer('session_id')
      .references(() => attendanceSessions.id, { onDelete: 'cascade' })
      .notNull(),
    studentId: integer('student_id')
      .references(() => studentProfiles.id, { onDelete: 'cascade' })
      .notNull(),
    previousStatus: text('previous_status'),
    newStatus: text('new_status').notNull(),
    previousRemark: text('previous_remark'),
    newRemark: text('new_remark'),
    changedByUserId: integer('changed_by_user_id')
      .references(() => users.id, { onDelete: 'restrict' })
      .notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('attendance_audit_session_idx').on(table.sessionId),
    index('attendance_audit_student_idx').on(table.studentId),
  ]
);

export const assignments = pgTable(
  'assignments',
  {
    id: serial('id').primaryKey(),
    title: text('title').notNull(),
    description: text('description').notNull(),
    deadline: timestamp('deadline').notNull(),
    assignToAll: boolean('assign_to_all').notNull().default(true),
    allowResubmission: boolean('allow_resubmission').notNull().default(true),
    referenceFileName: text('reference_file_name'),
    referenceFilePath: text('reference_file_path'),
    referenceFileMime: text('reference_file_mime'),
    referenceFileSize: integer('reference_file_size'),
    createdByUserId: integer('created_by_user_id')
      .references(() => users.id, { onDelete: 'restrict' })
      .notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('assignments_deadline_idx').on(table.deadline)]
);

export const assignmentTargets = pgTable(
  'assignment_targets',
  {
    id: serial('id').primaryKey(),
    assignmentId: integer('assignment_id')
      .references(() => assignments.id, { onDelete: 'cascade' })
      .notNull(),
    studentId: integer('student_id')
      .references(() => studentProfiles.id, { onDelete: 'cascade' })
      .notNull(),
  },
  (table) => [uniqueIndex('assignment_target_uidx').on(table.assignmentId, table.studentId)]
);

export const assignmentSubmissions = pgTable(
  'assignment_submissions',
  {
    id: serial('id').primaryKey(),
    assignmentId: integer('assignment_id')
      .references(() => assignments.id, { onDelete: 'cascade' })
      .notNull(),
    studentId: integer('student_id')
      .references(() => studentProfiles.id, { onDelete: 'cascade' })
      .notNull(),
    status: text('status').notNull().default('submitted'), // 'submitted' | 'late' | 'reviewed'
    submissionType: text('submission_type').notNull().default('file'), // 'file' | 'link'
    fileName: text('file_name'),
    filePath: text('file_path'),
    fileMime: text('file_mime'),
    fileSize: integer('file_size'),
    linkUrl: text('link_url'),
    studentNotes: text('student_notes'),
    mentorFeedback: text('mentor_feedback'),
    reviewedByUserId: integer('reviewed_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    reviewedAt: timestamp('reviewed_at'),
    submittedAt: timestamp('submitted_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('submission_assignment_student_uidx').on(table.assignmentId, table.studentId),
    index('submission_student_idx').on(table.studentId),
    index('submission_status_idx').on(table.status),
  ]
);

export const notifications = pgTable(
  'notifications',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    type: text('type').notNull(), // 'marked_absent' | 'assignment_created' | 'deadline_approaching' | 'assignment_submitted' | 'feedback_received'
    title: text('title').notNull(),
    message: text('message').notNull(),
    relatedEntityType: text('related_entity_type'),
    relatedEntityId: integer('related_entity_id'),
    isRead: boolean('is_read').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('notifications_user_read_idx').on(table.userId, table.isRead)]
);

export const mentorInvitations = pgTable('mentor_invitations', {
  id: serial('id').primaryKey(),
  email: text('email'),
  codeHash: text('code_hash').notNull(),
  invitedByUserId: integer('invited_by_user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  usedByUserId: integer('used_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  usedAt: timestamp('used_at'),
  expiresAt: timestamp('expires_at').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// Relations
export const usersRelations = relations(users, ({ one, many }) => ({
  studentProfile: one(studentProfiles, {
    fields: [users.id],
    references: [studentProfiles.userId],
  }),
  notifications: many(notifications),
}));

export const studentProfilesRelations = relations(studentProfiles, ({ one, many }) => ({
  user: one(users, {
    fields: [studentProfiles.userId],
    references: [users.id],
  }),
  attendanceRecords: many(attendanceRecords),
  sessionParticipants: many(sessionParticipants),
  submissions: many(assignmentSubmissions),
  assignmentTargets: many(assignmentTargets),
}));

export const attendanceSessionsRelations = relations(attendanceSessions, ({ many }) => ({
  records: many(attendanceRecords),
  participants: many(sessionParticipants),
  auditLogs: many(attendanceAuditLogs),
}));

export const sessionParticipantsRelations = relations(sessionParticipants, ({ one }) => ({
  session: one(attendanceSessions, {
    fields: [sessionParticipants.sessionId],
    references: [attendanceSessions.id],
  }),
  student: one(studentProfiles, {
    fields: [sessionParticipants.studentId],
    references: [studentProfiles.id],
  }),
}));

export const attendanceRecordsRelations = relations(attendanceRecords, ({ one }) => ({
  session: one(attendanceSessions, {
    fields: [attendanceRecords.sessionId],
    references: [attendanceSessions.id],
  }),
  student: one(studentProfiles, {
    fields: [attendanceRecords.studentId],
    references: [studentProfiles.id],
  }),
}));

export const attendanceAuditLogsRelations = relations(attendanceAuditLogs, ({ one }) => ({
  session: one(attendanceSessions, {
    fields: [attendanceAuditLogs.sessionId],
    references: [attendanceSessions.id],
  }),
  student: one(studentProfiles, {
    fields: [attendanceAuditLogs.studentId],
    references: [studentProfiles.id],
  }),
  changedBy: one(users, {
    fields: [attendanceAuditLogs.changedByUserId],
    references: [users.id],
  }),
}));

export const assignmentsRelations = relations(assignments, ({ one, many }) => ({
  createdBy: one(users, {
    fields: [assignments.createdByUserId],
    references: [users.id],
  }),
  targets: many(assignmentTargets),
  submissions: many(assignmentSubmissions),
}));

export const assignmentTargetsRelations = relations(assignmentTargets, ({ one }) => ({
  assignment: one(assignments, {
    fields: [assignmentTargets.assignmentId],
    references: [assignments.id],
  }),
  student: one(studentProfiles, {
    fields: [assignmentTargets.studentId],
    references: [studentProfiles.id],
  }),
}));

export const assignmentSubmissionsRelations = relations(assignmentSubmissions, ({ one }) => ({
  assignment: one(assignments, {
    fields: [assignmentSubmissions.assignmentId],
    references: [assignments.id],
  }),
  student: one(studentProfiles, {
    fields: [assignmentSubmissions.studentId],
    references: [studentProfiles.id],
  }),
}));
