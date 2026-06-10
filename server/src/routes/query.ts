import { Router, Request, Response } from 'express';
import { queryEvents } from '../services/storage';

export const queryRouter = Router();

queryRouter.get('/', (req: Request, res: Response): void => {
  const { appId, type, from, to, limit, offset } = req.query;

  try {
    const events = queryEvents({
      appId: appId as string | undefined,
      type: type as string | undefined,
      from: from ? parseInt(from as string, 10) : undefined,
      to: to ? parseInt(to as string, 10) : undefined,
      limit: limit ? parseInt(limit as string, 10) : undefined,
      offset: offset ? parseInt(offset as string, 10) : undefined,
    });

    // Parse JSON data fields before sending
    const parsed = events.map((event) => ({
      ...event,
      data: JSON.parse(event.data),
      resolved_stack: event.resolved_stack ? JSON.parse(event.resolved_stack) : null,
    }));

    res.json({
      total: parsed.length,
      events: parsed,
    });
  } catch (err) {
    console.error('[Monitor Server] Error querying events:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});
