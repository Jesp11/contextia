import type { ContextiaDb } from '../db/index.js';
import { EmailNotificationProvider } from './email.provider.js';
import type { NotificationProvider } from './provider.js';

export * from './provider.js';
export * from './email.provider.js';

export function createNotificationProvider(db: ContextiaDb): NotificationProvider {
  return new EmailNotificationProvider(db);
}
