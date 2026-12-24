import 'dotenv/config';
import * as Sentry from '@sentry/nestjs';

if (process.env.SENTRY_DSN) {
  const isProduction = process.env.NODE_ENV === 'production';
  // Number('') is 0, which would silently turn tracing off: empty means unset.
  const rawRate = process.env.SENTRY_TRACES_SAMPLE_RATE?.trim();
  const configuredRate = rawRate ? Number(rawRate) : NaN;
  const tracesSampleRate = Number.isFinite(configuredRate)
    ? configuredRate
    : isProduction
      ? 0.1
      : 1.0;

  Sentry.init({
    dsn: process.env.SENTRY_DSN,
    environment: process.env.NODE_ENV,
    tracesSampleRate,
    sendDefaultPii: false,
    beforeSend(event) {
      if (event.request) {
        delete event.request.data;
        delete event.request.cookies;
        // The panel searches customers by mobile number, and any header may
        // carry a credential.
        delete event.request.query_string;
        delete event.request.headers;
        event.request.url = event.request.url?.split('?')[0];
      }
      return event;
    },
  });
}
