import express from 'express';
import { corsMiddleware } from './middleware/cors';
import { authMiddleware } from './middleware/auth';
import { reportRouter } from './routes/report';
import { sourcemapRouter } from './routes/sourcemap';
import { queryRouter } from './routes/query';
import { initStorage } from './services/storage';

const app = express();
const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;

// Body parsing
app.use(express.json({ limit: '1mb' }));

// CORS
app.use(corsMiddleware());

// Health check
app.get('/health', (_req, res) => {
  res.json({ status: 'ok' });
});

// API routes
app.use('/api/v1/report', authMiddleware(), reportRouter);
app.use('/api/v1/sourcemap', authMiddleware(), sourcemapRouter);
app.use('/api/v1/events', authMiddleware(), queryRouter);

// Initialize storage and start
initStorage();

app.listen(PORT, () => {
  console.log(`[Monitor Server] Running on http://localhost:${PORT}`);
});

export default app;
