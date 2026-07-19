# SECURITY.md — Pharmacovigilance Platform

Summary of the security/compliance posture: what the codebase hardens, and what
remains a **manual / organizational responsibility** before this could touch real
patient data.

> ⚠️ This is a **reference architecture**, not a validated GxP/HIPAA system. Do
> not process real PHI/PII until every item under *Manual / organizational
> responsibilities* is completed and signed off.

---

## 1. What is hardened in code

### 1.1 MCP tool audit — input validation & least privilege

Every MCP tool across all six servers:

- **Validates input with Zod** before executing (`runTool` in `@pv/mcp-kit`
  `safeParse`s; invalid input → structured `invalid_input` error, never a throw).
- **Does only its stated job** (least privilege). No tool runs arbitrary SQL,
  deletes cases, or reaches outside its domain.
- **Never interpolates SQL.** `pv-database` uses the `@pv/shared` Drizzle query
  layer and parameterized `sql` templates only (including the pgvector search —
  the embedding is a bound `::vector` parameter).

Per-server least-privilege notes:

| Server | Guardrail |
| --- | --- |
| pv-database | No arbitrary SQL; report advancement only via `update_report_status` (records a human reviewer). |
| terminology | Read-only dictionary lookups. |
| email-ingestion | Sender allowlist + AE keyword filter on intake; provider behind an interface. |
| document-storage | MIME allowlist; large files returned by signed URL, not raw bytes. |
| regulatory-gateway | **Never** transmits to a live authority — validate + stage for human review only. |
| notifications | Structured templates; log-only driver by default. |

**Agent-level least privilege:** each sub-agent declares an `allowedTools` list;
the runner (`runAgent`) refuses any tool call outside it.

### 1.2 PHI/PII redaction

`@pv/shared/src/phi.ts` provides `redactPhi`, `redactRecord`, `auditSummary`,
and `deidentifiedSummary`. Applied:

- **Before logging** — the audit runner redacts input/output summaries before
  writing `agent_task_log`; `update_case_status` and `log_agent_action` redact
  via `auditSummary`.
- **Before any non-Claude third party** — the Duplicate Detection Agent embeds
  only `deidentifiedSummary(fields)` (drug, event, sex, coarsened age band —
  direct identifiers stripped). Raw ICSR fields are **never** sent to Voyage AI.

### 1.3 Human-gated regulatory submission

- `regulatory-gateway` only validates and **stages** drafts (`pending_review`);
  it has no code path to a health authority.
- Advancing a report (`approve` / `reject` / `submit`) requires
  `update_report_status`, which records the reviewer.
- Enforced at three layers: the gateway server, the orchestrator API
  (`/api/reports/:id/review` RBAC), and the web middleware.

### 1.4 Role-based access control (RBAC)

- Roles: `viewer`, `pv_analyst`, `pv_reviewer`, `pv_admin`
  (`apps/orchestrator/src/rbac.ts`).
- `report:approve` / `report:reject` → `pv_reviewer`, `pv_admin`;
  `report:submit` → `pv_admin`; `case:process` → `pv_analyst`, `pv_admin`.
- Web `middleware.ts` gates `/reports/[id]/review`; the orchestrator API enforces
  the same permissions on the write endpoints (defense in depth).

### 1.5 Encryption-at-rest configuration

- `infra/ENCRYPTION.md` documents encrypting the Postgres volume, document
  storage (SSE-KMS bucket for the S3 driver), and backups; and TLS in transit.

### 1.6 Secrets

- All secrets via environment (`.env`, git-ignored). `.env.example` uses
  placeholders only. No secrets in code or images.

---

## 2. Claude API surfaces & BAA scope

**In scope (programmatic API only), usable with de-identified-where-required data:**

- Claude **Messages API** (`/v1/messages`) via the official SDK — the only path
  the agents use.
- **Prompt caching** and **structured outputs** on the Messages API.
- Access via the direct Claude API **under a signed BAA**, or via **AWS Bedrock /
  Google Vertex AI / Microsoft Foundry** matching the confirmed HIPAA posture.

**Never use with real patient data:**

- **Console / Workbench**; **free / Pro / Team** plans; **Cowork** and other
  consumer/product surfaces; anything outside the signed BAA.

---

## 3. Manual / organizational responsibilities (NOT done in code)

- [ ] **Sign a BAA with Anthropic** (or configure Bedrock/Vertex/Foundry under
      your existing cloud BAA) before sending any PHI to the Messages API.
- [ ] **Voyage AI de-identification / BAA** — confirm Voyage's terms and that
      the de-identified summaries meet your de-ID standard (Safe Harbor / Expert
      Determination). If Voyage cannot be covered, switch to an in-VPC embedding
      model. Only de-identified text is sent today, but that is a code control,
      not a legal agreement.
- [ ] **Replace dev auth with a real IdP** — the `x-pv-role` header / `pv_role`
      cookie is dev-only. Wire OIDC/JWT with verified claims; keep the RBAC
      permission map.
- [ ] **Enable encryption at rest + TLS** per `infra/ENCRYPTION.md` for Postgres,
      Qdrant, and document storage; encrypt backups with a separate key in a KMS.
- [ ] **Column-level encryption / tokenization** for the most sensitive ICSR
      identifiers (e.g. `pgcrypto`) in addition to volume encryption.
- [ ] **Network hardening** — private subnets, restrict egress, lock CORS on the
      orchestrator (currently `*` for dev), put services behind an auth gateway.
- [ ] **Licensed MedDRA / WHO-DD** — replace the seeded sample dictionary with
      the licensed datasets (see the terminology server README).
- [ ] **GxP validation** — computer-system validation, audit-trail integrity
      (the `agent_task_log` is a foundation, not a validated 21 CFR Part 11
      control), change control, and SOPs.
- [ ] **Data retention & subject-rights** processes (GDPR/CCPA) for case data and
      embeddings; document retention + redaction of the audit trail.
- [ ] **Secrets management** — move from `.env` to a vault/KMS in all non-local
      environments; rotate keys.
- [ ] **Dependency & container scanning**, SBOM, and pinned image digests before
      production.

---

## 4. Quick self-audit checklist for new code

- New MCP tool? → Zod schema, least privilege, no SQL interpolation, README.
- New agent? → `allowedTools` minimal, `logAgentAction` on every run, only
  de-identified text to non-Claude services.
- New external call? → redact PHI first; confirm the vendor is BAA-covered.
- New write that advances a report? → must go through the human-gated path.
