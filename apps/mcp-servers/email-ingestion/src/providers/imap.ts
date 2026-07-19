/**
 * Real email provider: fetches unread AE-report emails over IMAP and sends
 * follow-up/notification replies over SMTP. Works with Gmail, Outlook, Yahoo,
 * or any provider that exposes IMAP+SMTP with an app-password — no OAuth app
 * registration required. See README.md for the exact env vars.
 *
 * A fresh IMAP connection is opened per call (this provider is invoked
 * occasionally — CLI polling, not high-throughput streaming — so a long-lived
 * connection isn't worth the added failure modes of a stale/dropped socket).
 */
import { ImapFlow } from 'imapflow';
import { simpleParser } from 'mailparser';
import nodemailer from 'nodemailer';
import { env, requireEnv } from '@pv/shared';
import type { EmailMessage, EmailProvider, OutboundEmail } from './types.js';
import { looksLikeAeReport } from './filter.js';

function imapSecure(): boolean {
  return env.EMAIL_IMAP_SECURE !== 'false';
}
function smtpSecure(): boolean {
  return env.EMAIL_SMTP_SECURE !== 'false';
}

async function withImapClient<T>(fn: (client: ImapFlow) => Promise<T>): Promise<T> {
  const client = new ImapFlow({
    host: requireEnv('EMAIL_IMAP_HOST'),
    port: env.EMAIL_IMAP_PORT,
    secure: imapSecure(),
    auth: {
      user: requireEnv('EMAIL_IMAP_USER'),
      pass: requireEnv('EMAIL_IMAP_PASSWORD'),
    },
    logger: false,
  });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.logout().catch(() => client.close());
  }
}

export class ImapSmtpEmailProvider implements EmailProvider {
  async fetchUnreadAeEmails(_mailbox: string, limit = 20): Promise<EmailMessage[]> {
    return withImapClient(async (client) => {
      const lock = await client.getMailboxLock(env.EMAIL_IMAP_MAILBOX);
      try {
        const uids = await client.search({ seen: false }, { uid: true });
        if (!uids || uids.length === 0) return [];

        // IMAP UIDs increase monotonically as mail arrives, so the LAST `limit`
        // entries are the most recently received. A real inbox can have
        // thousands of unread messages — fetching every one of them (each a
        // full message download) instead of just the recent ones is the
        // difference between seconds and tens of minutes.
        const recentUids = uids.slice(-limit).reverse(); // newest first

        const messages: EmailMessage[] = [];
        for (const uid of recentUids) {
          const msg = await client.fetchOne(uid, { source: true }, { uid: true });
          if (!msg || !msg.source) continue;
          const parsed = await simpleParser(msg.source);
          const from = parsed.from?.text ?? 'unknown@unknown';
          const subject = parsed.subject ?? '(no subject)';
          const body = parsed.text ?? parsed.html?.toString() ?? '';
          if (!looksLikeAeReport(from, subject, body)) continue;
          messages.push({
            id: String(uid),
            from,
            to: Array.isArray(parsed.to) ? undefined : parsed.to?.text,
            subject,
            body,
            received_at: (parsed.date ?? new Date()).toISOString(),
            unread: true,
          });
        }
        return messages;
      } finally {
        lock.release();
      }
    });
  }

  async markProcessed(emailId: string): Promise<{ ok: boolean }> {
    const uid = Number(emailId);
    if (!Number.isFinite(uid)) return { ok: false };
    return withImapClient(async (client) => {
      const lock = await client.getMailboxLock(env.EMAIL_IMAP_MAILBOX);
      try {
        await client.messageFlagsAdd({ uid: String(uid) }, ['\\Seen'], { uid: true });
        return { ok: true };
      } finally {
        lock.release();
      }
    });
  }

  async send(email: OutboundEmail): Promise<{ id: string }> {
    const transporter = nodemailer.createTransport({
      host: requireEnv('EMAIL_SMTP_HOST'),
      port: env.EMAIL_SMTP_PORT,
      secure: smtpSecure(),
      auth: {
        user: env.EMAIL_SMTP_USER ?? requireEnv('EMAIL_IMAP_USER'),
        pass: env.EMAIL_SMTP_PASSWORD ?? requireEnv('EMAIL_IMAP_PASSWORD'),
      },
    });
    const from = env.EMAIL_FROM_ADDRESS ?? env.EMAIL_SMTP_USER ?? requireEnv('EMAIL_IMAP_USER');
    const info = await transporter.sendMail({
      from,
      to: email.to,
      subject: email.subject,
      text: email.body,
    });
    return { id: info.messageId ?? `smtp-${Date.now()}` };
  }
}
