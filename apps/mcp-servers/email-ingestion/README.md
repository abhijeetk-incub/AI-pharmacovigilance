# email-ingestion MCP server (`@pv/mcp-email-ingestion`)

Ingests AE-report emails and sends follow-ups/notifications. The provider is
behind an interface (`src/providers/types.ts`) so it can be swapped without
touching tool or agent code.

| Tool | Purpose |
| --- | --- |
| `fetch_unread_ae_emails` | Unread emails matching AE criteria (keywords + sender allowlist). |
| `mark_email_processed` | Mark an email processed (won't be re-ingested). |
| `send_followup_email` | Request missing ICSR info from a reporter (Validation Agent). |
| `send_notification_email` | General notification email (Notification Agent). |

## Providers

- **`mock`** (default, dev): reads/writes a local JSON mailbox
  (`EMAIL_MAILBOX_FILE`, default `./.mailbox/mailbox.json`). Seeded with one
  AE email and one non-AE email so `fetch_unread_ae_emails` returns realistic
  results. Outbound mail is appended to the file's `outbox`.
- **`imap`** (real): fetches unread mail over IMAP and sends follow-up/
  notification replies over SMTP (`src/providers/imap.ts`). Works with Gmail,
  Outlook, Yahoo, or any provider that supports IMAP+SMTP with an
  app-password — **no OAuth app registration required**. Set:

  ```bash
  EMAIL_PROVIDER=imap
  EMAIL_IMAP_HOST=imap.gmail.com
  EMAIL_IMAP_USER=you@gmail.com
  EMAIL_IMAP_PASSWORD=<app-password>       # not your normal login password
  EMAIL_SMTP_HOST=smtp.gmail.com
  # EMAIL_SMTP_USER / EMAIL_SMTP_PASSWORD default to the IMAP ones if unset
  ```

  A fresh IMAP connection is opened per call (this provider is polled
  occasionally, not held open for streaming — see `ingest-email` CLI below).
  The same AE-detection heuristic (`src/providers/filter.ts`) used by the mock
  provider filters real mail too — keyword match in subject/body **and** a
  sender-domain allowlist, so promotional/spam mail is skipped automatically.

- **`gmail` / `msgraph`** (OAuth, not yet implemented): implement
  `EmailProvider` in `src/providers/<name>.ts` and register it in
  `src/providers/index.ts`. Set `EMAIL_PROVIDER` accordingly. Tool contracts
  are unchanged.

## Real end-to-end ingestion

```bash
pnpm --filter @pv/orchestrator ingest-email
```

Fetches unread AE emails → creates a case (`source_channel: 'email'`) → marks
the email processed → runs the full 8-agent pipeline, with live terminal
tracing (see the orchestrator README's Observability section). Works
identically whether `EMAIL_PROVIDER` is `mock` or `imap`.

## Run standalone

```bash
pnpm --filter @pv/mcp-email-ingestion start
```
