import type { EventContext } from '../types/events';
import type { UserInfo } from '../types/config';
import { generateUUID } from '../utils/uuid';

export class Context {
  private sessionId: string;
  private user: UserInfo | undefined;

  constructor() {
    this.sessionId = generateUUID();
  }

  getContext(): EventContext {
    const ctx: EventContext = {
      url: typeof window !== 'undefined' ? window.location.href : '',
      userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
      sessionId: this.sessionId,
    };
    if (this.user) {
      ctx.user = this.user;
    }
    return ctx;
  }

  setUser(user: UserInfo | null): void {
    this.user = user ?? undefined;
  }
}
