export type NotificationEventType =
  | 'deviation_pending'
  | 'release_alert'
  | 'changes_requested'
  | 'feedback_resolved';

export interface NotificationMessage {
  projectId: string;
  recipientEmail: string;
  eventType: NotificationEventType;
  referenceCode?: string;
  subject: string;
  textBody: string;
  htmlBody?: string;
}

export interface NotificationProvider {
  send(message: NotificationMessage): Promise<void>;
}
