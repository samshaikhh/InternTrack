import fs from 'node:fs';
import express, { Request, Response, NextFunction } from 'express';
import { db } from '../db/index.ts';
import {
  assignments,
  assignmentSubmissions,
  assignmentTargets,
} from '../db/schema.ts';
import { and, eq } from 'drizzle-orm';
import { AuthRequest, requireAuth } from '../middleware/auth.ts';
import { resolveSafeUploadPath } from './upload.ts';
import studentsRouter from './routes/students.ts';
import attendanceRouter from './routes/attendance.ts';
import assignmentsRouter from './routes/assignments.ts';
import reportsRouter from './routes/reports.ts';
import dashboardRouter from './routes/dashboard.ts';
import accountRouter from './routes/notifications.ts';
import sessionsRouter from './routes/sessions.ts';

export function createApiApp() {
  const app = express();

  app.use(express.json({ limit: '5mb' }));
  app.use(express.urlencoded({ extended: true }));

  // Health probe (no eager DB query on startup)
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  // API Routes
  app.use('/api', accountRouter);
  app.use('/api/dashboard', dashboardRouter);
  app.use('/api/students', studentsRouter);
  app.use('/api/sessions', sessionsRouter);
  app.use('/api/attendance', attendanceRouter);
  app.use('/api/assignments', assignmentsRouter);
  app.use('/api/reports', reportsRouter);

  // Secure File Downloads
  app.get(
    '/api/files/reference/:assignmentId',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const assignmentId = Number(req.params.assignmentId);
        if (!Number.isInteger(assignmentId) || assignmentId <= 0) {
          res.status(400).json({ error: 'Invalid assignment ID.' });
          return;
        }

        const rows = await db
          .select()
          .from(assignments)
          .where(eq(assignments.id, assignmentId))
          .limit(1);
        if (rows.length === 0 || !rows[0].referenceFilePath) {
          res.status(404).json({ error: 'Reference file not found.' });
          return;
        }
        const assignment = rows[0];

        if (req.dbUser!.role !== 'mentor') {
          if (!req.studentProfile) {
            res.status(403).json({ error: 'Forbidden.' });
            return;
          }
          if (!assignment.assignToAll) {
            const target = await db
              .select()
              .from(assignmentTargets)
              .where(
                and(
                  eq(assignmentTargets.assignmentId, assignmentId),
                  eq(assignmentTargets.studentId, req.studentProfile.id)
                )
              )
              .limit(1);
            if (target.length === 0) {
              res.status(403).json({ error: 'Forbidden.' });
              return;
            }
          }
        }

        const safePath = resolveSafeUploadPath(
          'references',
          assignment.referenceFilePath!
        );
        if (!safePath || !fs.existsSync(safePath)) {
          res.status(404).json({ error: 'File no longer exists on server.' });
          return;
        }

        res.download(safePath, assignment.referenceFileName || 'reference');
      } catch (error) {
        console.error('Reference download error:', error);
        res.status(500).json({ error: 'Failed to download reference file.' });
      }
    }
  );

  app.get(
    '/api/files/submission/:submissionId',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const submissionId = Number(req.params.submissionId);
        if (!Number.isInteger(submissionId) || submissionId <= 0) {
          res.status(400).json({ error: 'Invalid submission ID.' });
          return;
        }

        const rows = await db
          .select()
          .from(assignmentSubmissions)
          .where(eq(assignmentSubmissions.id, submissionId))
          .limit(1);
        if (rows.length === 0 || !rows[0].filePath) {
          res.status(404).json({ error: 'Submission file not found.' });
          return;
        }
        const submission = rows[0];
        const storedFilePath = submission.filePath;
        if (!storedFilePath) {
          res.status(404).json({ error: 'Submission file not found.' });
          return;
        }

        if (req.dbUser!.role !== 'mentor') {
          if (
            !req.studentProfile ||
            req.studentProfile.id !== submission.studentId
          ) {
            res.status(403).json({ error: 'Forbidden.' });
            return;
          }
        }

        const safePath = resolveSafeUploadPath('submissions', storedFilePath);
        if (!safePath || !fs.existsSync(safePath)) {
          res.status(404).json({ error: 'File no longer exists on server.' });
          return;
        }

        res.download(safePath, submission.fileName || 'submission');
      } catch (error) {
        console.error('Submission download error:', error);
        res.status(500).json({ error: 'Failed to download submission file.' });
      }
    }
  );

  // Express Error Handler (handles Multer & unexpected API errors)
  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    console.error('API Error:', err);
    if (err?.code === 'LIMIT_FILE_SIZE') {
      res.status(400).json({ error: 'File exceeds the 15 MB upload limit.' });
      return;
    }
    res.status(err?.status || 500).json({
      error: err?.message || 'An unexpected server error occurred.',
    });
  });

  return app;
}
