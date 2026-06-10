interface EventBatch {
  appId: string;
  release?: string;
  environment?: string;
  sentAt: number;
  events: Array<{
    id: string;
    type: string;
    timestamp: number;
    context: {
      url: string;
      userAgent: string;
      sessionId: string;
      user?: { id: string; [key: string]: unknown };
    };
    data: unknown;
  }>;
}

export function validateEventBatch(body: unknown): { valid: true; batch: EventBatch } | { valid: false; error: string } {
  if (!body || typeof body !== 'object') {
    return { valid: false, error: 'Request body must be a JSON object' };
  }

  const b = body as Record<string, unknown>;

  if (typeof b.appId !== 'string' || !b.appId) {
    return { valid: false, error: 'appId is required and must be a string' };
  }

  if (typeof b.sentAt !== 'number') {
    return { valid: false, error: 'sentAt is required and must be a number' };
  }

  if (!Array.isArray(b.events) || b.events.length === 0) {
    return { valid: false, error: 'events must be a non-empty array' };
  }

  for (let i = 0; i < b.events.length; i++) {
    const event = b.events[i] as Record<string, unknown>;

    if (typeof event.id !== 'string') {
      return { valid: false, error: `events[${i}].id must be a string` };
    }
    if (typeof event.type !== 'string') {
      return { valid: false, error: `events[${i}].type must be a string` };
    }
    if (typeof event.timestamp !== 'number') {
      return { valid: false, error: `events[${i}].timestamp must be a number` };
    }
    if (!event.context || typeof event.context !== 'object') {
      return { valid: false, error: `events[${i}].context must be an object` };
    }
    if (event.data === undefined || event.data === null) {
      return { valid: false, error: `events[${i}].data is required` };
    }
  }

  return { valid: true, batch: body as EventBatch };
}
