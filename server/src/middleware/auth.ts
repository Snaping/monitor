import { Request, Response, NextFunction } from 'express';

/**
 * Simple auth middleware.
 * Validates the appId is present in the request body or x-api-key header.
 * In production, this would check against a database of valid API keys.
 */
export function authMiddleware() {
  return (req: Request, res: Response, next: NextFunction): void => {
    // Skip auth for GET requests (query endpoint uses query params)
    if (req.method === 'GET') {
      next();
      return;
    }

    const apiKey = req.headers['x-api-key'] as string | undefined;
    const bodyAppId = req.body?.appId as string | undefined;

    if (!apiKey && !bodyAppId) {
      res.status(401).json({ error: 'Missing appId or x-api-key' });
      return;
    }

    next();
  };
}
