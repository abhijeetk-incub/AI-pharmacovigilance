# notifications MCP server (`@pv/mcp-notifications`)

Sends role-appropriate notifications with a structured templating system, so
agents pass structured data rather than hand-written prose.

| Tool | Purpose |
| --- | --- |
| `notify_slack` | Message a Slack channel. |
| `notify_teams` | Message via a Teams incoming-webhook URL. |
| `notify_sms` | Send an SMS (stub / log-only in dev; wire Twilio for prod). |
| `notify_email` | Email — delegates to `email-ingestion.send_notification_email`. |

Each tool accepts **either** a raw `message` **or** a `template` + `data`:

| Template | `data` fields |
| --- | --- |
| `case_escalated` | `case_id`, `severity`, `drug?`, `event?`, `reason?` |
| `report_drafted` | `case_id`, `report_id?`, `report_type?`, `valid?` |
| `followup_needed` | `case_id`, `missing[]`, `reporter?` |

Driver via `NOTIFICATION_DRIVER` (`log` default → appends to `./.outbox/notifications.json`
and stderr). Real transports (`slack` / `teams` / `twilio`) plug in behind the
same tool contract.

## Run standalone

```bash
pnpm --filter @pv/mcp-notifications start
```
