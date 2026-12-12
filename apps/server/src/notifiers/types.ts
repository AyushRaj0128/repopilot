export interface NotificationField {
  title: string;
  value: string;
  short?: boolean;
}

export interface NotificationMessage {
  title: string;
  summary: string;
  severity?: 'info' | 'warn' | 'error' | 'success';
  url?: string;
  fields?: NotificationField[];
  dashboardUrl?: string;
}

export interface Notifier {
  send(webhookUrl: string, message: NotificationMessage): Promise<void>;
}
