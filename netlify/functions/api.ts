import express from 'express';
import serverless from 'serverless-http';
import { createApiApp } from '../../src/server/app.ts';

const wrapper = express();

// Normalize Netlify function path prefixes so Express routes always receive /api/*
wrapper.use((req, _res, next) => {
  const fnPrefix = '/.netlify/functions/api';
  if (req.url === fnPrefix || req.url === `${fnPrefix}/`) {
    req.url = '/api';
  } else if (req.url.startsWith(`${fnPrefix}/`)) {
    req.url = `/api${req.url.slice(fnPrefix.length)}`;
  } else if (!req.url.startsWith('/api')) {
    req.url = req.url.startsWith('/') ? `/api${req.url}` : `/api/${req.url}`;
  }
  next();
});

wrapper.use(createApiApp());

export const handler = serverless(wrapper, {
  binary: [
    'application/pdf',
    'application/zip',
    'application/x-zip-compressed',
    'application/octet-stream',
    'application/vnd.openxmlformats-officedocument.*',
    'image/*',
    'multipart/form-data',
  ],
});
