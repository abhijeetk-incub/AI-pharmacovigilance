/**
 * Provider seam. The mock (file-backed) provider is used for local dev; swap in
 * Gmail API or Microsoft Graph by implementing this interface and registering it
 * in the factory (providers/index.ts). Agent + tool code never changes.
 */
export interface EmailMessage {
  id: string;
  from: string;
  to?: string;
  subject: string;
  body: string;
  received_at: string;
  unread: boolean;
}

export interface OutboundEmail {
  to: string;
  subject: string;
  body: string;
  meta?: Record<string, unknown>;
}

export interface EmailProvider {
  /**
   * Pull unread messages matching AE-report criteria (keywords + sender
   * allowlist). `limit` bounds how many of the MOST RECENT unread messages are
   * inspected — real inboxes can have thousands of unread messages, and
   * fetching every one of them is prohibitively slow.
   */
  fetchUnreadAeEmails(mailbox: string, limit?: number): Promise<EmailMessage[]>;
  markProcessed(emailId: string): Promise<{ ok: boolean }>;
  send(email: OutboundEmail): Promise<{ id: string }>;
}
