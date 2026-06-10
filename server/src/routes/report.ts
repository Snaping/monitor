import { Router, Request, Response } from 'express';
import { validateEventBatch } from '../services/validator';
import { insertEvent } from '../services/storage';
import { resolveStackTrace } from '../services/sourcemap-parser';

export const reportRouter = Router();

reportRouter.post('/', async (req: Request, res: Response): Promise<void> => {
  const result = validateEventBatch(req.body);

  if (!result.valid) {
    res.status(400).json({ error: result.error });
    return;
  }

  const { batch } = result;

  try {
    for (const event of batch.events) {
      let resolvedStack = undefined;

      // Attempt sourcemap resolution for error events
      if (event.type === 'error' && batch.release) {
        const errorData = event.data as { frames?: Array<{ filename: string; lineno: number; colno: number; function: string }> };
        if (errorData.frames && errorData.frames.length > 0) {
          try {
            resolvedStack = await resolveStackTrace(
              errorData.frames,
              batch.appId,
              batch.release,
            );
          } catch {
            // SourceMap resolution is best-effort
          }
        }
      }

      insertEvent({
        id: event.id,
        appId: batch.appId,
        type: event.type,
        timestamp: event.timestamp,
        url: event.context.url,
        userAgent: event.context.userAgent,
        sessionId: event.context.sessionId,
        userId: event.context.user?.id,
        data: event.data,
        resolvedStack,
      });
    }

    res.status(204).send();
  } catch (err) {
    console.error('[Monitor Server] Error processing report:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});
