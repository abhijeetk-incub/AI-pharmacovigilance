import { env } from '@pv/shared';
import { MockEmailProvider } from './mock.js';
import { ImapSmtpEmailProvider } from './imap.js';
import type { EmailProvider } from './types.js';

let provider: EmailProvider | undefined;

/** Factory: returns the configured provider. Add Gmail/MS Graph impls here. */
export function getEmailProvider(): EmailProvider {
  if (provider) return provider;
  switch (env.EMAIL_PROVIDER) {
    case 'mock':
      provider = new MockEmailProvider(env.EMAIL_MAILBOX_FILE);
      break;
    case 'imap':
      provider = new ImapSmtpEmailProvider();
      break;
    case 'gmail':
    case 'msgraph':
      // OAuth-based providers plug in here. Kept as a clear seam.
      throw new Error(
        `EMAIL_PROVIDER=${env.EMAIL_PROVIDER} not wired yet — implement providers/${env.EMAIL_PROVIDER}.ts`,
      );
    default:
      provider = new MockEmailProvider(env.EMAIL_MAILBOX_FILE);
  }
  return provider;
}

export * from './types.js';
