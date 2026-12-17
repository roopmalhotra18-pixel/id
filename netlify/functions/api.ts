import serverless from 'serverless-http';
import { flushDatabasePersistence, refreshDatabasePersistence } from '../../src/db/database';
import { createApiApp } from '../../src/server/app';

let cachedHandler: ReturnType<typeof serverless> | null = null;
let coldStart = true;

async function getHandler() {
  if (!cachedHandler) {
    const app = await createApiApp();
    cachedHandler = serverless(app);
  }
  return cachedHandler;
}

export async function handler(event: object, context: object = {}) {
  try {
    const fn = await getHandler();
    if (coldStart) {
      coldStart = false;
    } else {
      await refreshDatabasePersistence();
    }
    const response = (await fn(event, context)) as {
      statusCode?: number;
      headers?: Record<string, string | number | boolean>;
      body?: string;
    };
    await flushDatabasePersistence();
    return response;
  } catch (err) {
    const message =
      err instanceof Error && err.message
        ? err.message
        : 'Serverless API handler failed.';
    return {
      statusCode: 500,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
      },
      body: JSON.stringify({ error: message }),
    };
  }
}
