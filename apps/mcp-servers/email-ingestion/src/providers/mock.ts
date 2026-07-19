import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import type { EmailMessage, EmailProvider, OutboundEmail } from './types.js';
import { looksLikeAeReport } from './filter.js';

interface MailboxFile {
  inbox: EmailMessage[];
  outbox: Array<OutboundEmail & { id: string; sent_at: string }>;
  processed: string[];
}

function seedMailbox(): MailboxFile {
  return {
    inbox: [
      {
        id: 'mock-email-1',
        from: 'dr.alvarez@stmarys-clinic.org',
        to: 'pv-intake@ourcompany.example',
        subject: 'Suspected adverse reaction - diltiazem',
        body: 'Reporting a 68 year old male (J.D.) with severe hypotension ~6h after starting Cardizem 120mg. Admitted overnight. Onset 2026-05-02. Dr. M. Alvarez.',
        received_at: '2026-05-03T09:15:00Z',
        unread: true,
      },
      {
        id: 'mock-email-2',
        from: 'newsletter@marketing.example',
        to: 'pv-intake@ourcompany.example',
        subject: 'Weekly deals just for you',
        body: 'Not an adverse event — promotional content.',
        received_at: '2026-05-03T10:00:00Z',
        unread: true,
      },
    ],
    outbox: [],
    processed: [],
  };
}

export class MockEmailProvider implements EmailProvider {
  constructor(private readonly filePath: string) {}

  private async load(): Promise<MailboxFile> {
    try {
      const raw = await readFile(this.filePath, 'utf8');
      return JSON.parse(raw) as MailboxFile;
    } catch {
      const seeded = seedMailbox();
      await this.save(seeded);
      return seeded;
    }
  }

  private async save(m: MailboxFile): Promise<void> {
    await mkdir(dirname(resolve(this.filePath)), { recursive: true });
    await writeFile(this.filePath, JSON.stringify(m, null, 2), 'utf8');
  }

  async fetchUnreadAeEmails(_mailbox: string, limit = 20): Promise<EmailMessage[]> {
    const m = await this.load();
    const matches = m.inbox.filter(
      (msg) => msg.unread && looksLikeAeReport(msg.from, msg.subject, msg.body),
    );
    return matches.slice(-limit).reverse(); // newest first, same contract as the real provider
  }

  async markProcessed(emailId: string): Promise<{ ok: boolean }> {
    const m = await this.load();
    const msg = m.inbox.find((x) => x.id === emailId);
    if (!msg) return { ok: false };
    msg.unread = false;
    if (!m.processed.includes(emailId)) m.processed.push(emailId);
    await this.save(m);
    return { ok: true };
  }

  async send(email: OutboundEmail): Promise<{ id: string }> {
    const m = await this.load();
    const id = `mock-out-${m.outbox.length + 1}`;
    m.outbox.push({ ...email, id, sent_at: new Date().toISOString() });
    await this.save(m);
    return { id };
  }
}
