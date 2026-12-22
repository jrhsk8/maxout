/** Reports crashes to the database. */

import type { NewClientError } from '@trainer/data';

export interface ErrorLogDb {
  insertClientError(report: NewClientError): Promise<void>;
}

/** So a page that keeps crashing doesn't flood us. */
const MAX_REPORTS_PER_SESSION = 10;
/** Client-side truncation, mirroring the schema's CHECK caps. */
const MAX_MESSAGE = 500;
const MAX_STACK = 5000;
const MAX_CONTEXT = 300;

/** Only saves the page, not the rest of the address, because that can have a private link in it. */
export function installErrorTelemetry(db: ErrorLogDb, userId: string | null): () => void {
  const seen = new Set<string>();
  let sent = 0;

  const report = (message: string, stack?: string) => {
    const trimmed = (message || 'unknown error').slice(0, MAX_MESSAGE);
    if (sent >= MAX_REPORTS_PER_SESSION || seen.has(trimmed)) return;
    seen.add(trimmed);
    sent++;
    const context = window.location.pathname.slice(0, MAX_CONTEXT);
    void db
      .insertClientError({
        userId,
        message: trimmed,
        stack: stack?.slice(0, MAX_STACK),
        context,
      })
      .catch(() => {
        // If this fails, don't throw, or it would report itself.
      });
  };

  const onError = (event: ErrorEvent) => {
    report(event.message, event.error instanceof Error ? event.error.stack : undefined);
  };
  const onRejection = (event: Event) => {
    const reason = (event as PromiseRejectionEvent).reason;
    if (reason instanceof Error) {
      report(`unhandledrejection: ${reason.message}`, reason.stack);
    } else {
      report(`unhandledrejection: ${String(reason).slice(0, 200)}`);
    }
  };
  window.addEventListener('error', onError);
  window.addEventListener('unhandledrejection', onRejection);
  return () => {
    window.removeEventListener('error', onError);
    window.removeEventListener('unhandledrejection', onRejection);
  };
}
