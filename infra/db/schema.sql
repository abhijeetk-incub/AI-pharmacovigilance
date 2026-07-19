-- =============================================================================
-- Pharmacovigilance platform — PostgreSQL schema (source of truth)
-- Mirrored by the Drizzle models in packages/shared/src/schema/.
-- Idempotent: safe to run repeatedly and on container init.
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";   -- gen_random_uuid()
CREATE EXTENSION IF NOT EXISTS "vector";     -- pgvector

-- ------------------------------------------------------------------ enums ----
DO $$ BEGIN
  CREATE TYPE ae_source_channel AS ENUM ('email', 'portal', 'voice', 'pdf', 'chat');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE ae_case_status AS ENUM (
    'intake',
    'validating',
    'input_required',
    'coding',
    'duplicate_check',
    'seriousness',
    'signal_review',
    'reporting',
    'notified',
    'closed',
    'failed'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE duplicate_link_status AS ENUM ('confirmed', 'likely', 'rejected', 'pending_review');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE seriousness_severity AS ENUM ('non_serious', 'serious', 'fatal');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE report_status AS ENUM ('draft', 'validation_failed', 'pending_review', 'approved', 'rejected', 'submitted');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- --------------------------------------------------------------- ae_cases ----
CREATE TABLE IF NOT EXISTS ae_cases (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_channel     ae_source_channel NOT NULL,
  raw_input          TEXT NOT NULL,
  structured_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  status             ae_case_status NOT NULL DEFAULT 'intake',
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ae_cases_status_idx  ON ae_cases (status);
CREATE INDEX IF NOT EXISTS ae_cases_channel_idx ON ae_cases (source_channel);

-- --------------------------------------------------------- ae_case_fields ----
-- Normalized ICSR-style fields, 1:1 with a case (multi-valued extras in jsonb).
CREATE TABLE IF NOT EXISTS ae_case_fields (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id            UUID NOT NULL UNIQUE REFERENCES ae_cases(id) ON DELETE CASCADE,

  -- Patient (identifiable-patient requirement met if any present)
  patient_initials   TEXT,
  patient_age        INTEGER,
  patient_age_unit   TEXT,          -- years | months | days
  patient_sex        TEXT,          -- male | female | other | unknown
  patient_weight_kg  NUMERIC(6,2),

  -- Reporter (identifiable-reporter requirement)
  reporter_name      TEXT,
  reporter_type      TEXT,          -- physician | pharmacist | consumer | other
  reporter_email     TEXT,
  reporter_phone     TEXT,

  -- Suspect drug (primary)
  suspect_drug       TEXT,
  drug_indication    TEXT,
  drug_dose          TEXT,
  drug_route         TEXT,

  -- Event (primary)
  event_description  TEXT,
  event_onset_date   DATE,
  event_outcome      TEXT,          -- recovered | recovering | not_recovered | fatal | unknown

  -- Multi-valued extras + free narrative
  concomitant_meds   JSONB NOT NULL DEFAULT '[]'::jsonb,
  additional_drugs   JSONB NOT NULL DEFAULT '[]'::jsonb,
  additional_events  JSONB NOT NULL DEFAULT '[]'::jsonb,
  narrative          TEXT,

  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------- medical_codes ---
CREATE TABLE IF NOT EXISTS medical_codes (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id        UUID NOT NULL REFERENCES ae_cases(id) ON DELETE CASCADE,
  source_text    TEXT,                 -- the free-text symptom/drug that was coded
  meddra_term    TEXT,
  meddra_code    TEXT,
  who_dd_code    TEXT,
  coded_by_agent TEXT NOT NULL,
  confidence     NUMERIC(4,3),         -- 0.000 .. 1.000
  needs_review   BOOLEAN NOT NULL DEFAULT false,
  rationale      TEXT,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS medical_codes_case_idx ON medical_codes (case_id);

-- --------------------------------------------------------- duplicate_links ---
CREATE TABLE IF NOT EXISTS duplicate_links (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id_a        UUID NOT NULL REFERENCES ae_cases(id) ON DELETE CASCADE,
  case_id_b        UUID NOT NULL REFERENCES ae_cases(id) ON DELETE CASCADE,
  similarity_score NUMERIC(5,4) NOT NULL,
  status           duplicate_link_status NOT NULL DEFAULT 'pending_review',
  rationale        TEXT,
  detected_by      TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT duplicate_links_distinct CHECK (case_id_a <> case_id_b)
);
-- Order-independent uniqueness for a pair.
CREATE UNIQUE INDEX IF NOT EXISTS duplicate_links_pair_uniq
  ON duplicate_links (LEAST(case_id_a, case_id_b), GREATEST(case_id_a, case_id_b));

-- --------------------------------------------------- seriousness_assessments -
CREATE TABLE IF NOT EXISTS seriousness_assessments (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id              UUID NOT NULL REFERENCES ae_cases(id) ON DELETE CASCADE,
  severity             seriousness_severity NOT NULL,
  priority             TEXT,              -- expedited | routine (derived)
  seriousness_criteria JSONB NOT NULL DEFAULT '{}'::jsonb, -- {death,life_threatening,hospitalization,disability,congenital_anomaly,other_mic}
  assessed_by          TEXT NOT NULL,
  rationale            TEXT NOT NULL,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS seriousness_case_idx ON seriousness_assessments (case_id);

-- ----------------------------------------------------------- safety_signals --
CREATE TABLE IF NOT EXISTS safety_signals (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  description      TEXT NOT NULL,
  drug             TEXT,
  event            TEXT,
  related_case_ids UUID[] NOT NULL DEFAULT '{}',
  confidence       NUMERIC(4,3),
  detected_by      TEXT,
  detected_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ------------------------------------------------------- regulatory_reports --
CREATE TABLE IF NOT EXISTS regulatory_reports (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id        UUID NOT NULL REFERENCES ae_cases(id) ON DELETE CASCADE,
  report_type    TEXT NOT NULL,         -- e2b_r3 | ...
  draft_payload  JSONB NOT NULL DEFAULT '{}'::jsonb,
  citations      JSONB NOT NULL DEFAULT '[]'::jsonb,
  validation     JSONB NOT NULL DEFAULT '{}'::jsonb, -- last validate_e2b_payload result
  status         report_status NOT NULL DEFAULT 'draft',
  reviewed_by    TEXT,
  review_notes   TEXT,
  generated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS regulatory_reports_case_idx ON regulatory_reports (case_id);

-- ----------------------------------------------------------- agent_task_log --
-- Audit trail. One row per sub-agent invocation.
CREATE TABLE IF NOT EXISTS agent_task_log (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id        UUID REFERENCES ae_cases(id) ON DELETE CASCADE,
  agent_name     TEXT NOT NULL,
  model_used     TEXT,
  input_summary  TEXT,                  -- PHI-redacted
  output_summary TEXT,                  -- PHI-redacted
  tool_calls     JSONB NOT NULL DEFAULT '[]'::jsonb,
  status         TEXT NOT NULL DEFAULT 'ok',   -- ok | error
  error          TEXT,
  latency_ms     INTEGER,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS agent_task_log_case_idx ON agent_task_log (case_id, created_at);

-- --------------------------------------------------------- case_embeddings ---
CREATE TABLE IF NOT EXISTS case_embeddings (
  case_id     UUID PRIMARY KEY REFERENCES ae_cases(id) ON DELETE CASCADE,
  embedding   vector(1024) NOT NULL,
  model_name  TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- Cosine-distance ANN index. HNSW gives accurate recall at any data size
-- (IVFFlat needs many rows + probe tuning to avoid empty-list misses).
CREATE INDEX IF NOT EXISTS case_embeddings_cos_idx
  ON case_embeddings USING hnsw (embedding vector_cosine_ops);

-- --------------------------------------- terminology dictionary (dev seed) ---
-- Local stand-in for the licensed MedDRA / WHO-DD datasets. In production this
-- is replaced by the real licensed dictionaries (see terminology MCP README).
CREATE TABLE IF NOT EXISTS meddra_terms (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  preferred_term TEXT NOT NULL,
  meddra_code  TEXT NOT NULL,
  soc          TEXT,                    -- system organ class
  synonyms     TEXT[] NOT NULL DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS meddra_terms_pt_idx ON meddra_terms (lower(preferred_term));

CREATE TABLE IF NOT EXISTS who_dd_drugs (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  drug_name   TEXT NOT NULL,
  who_dd_code TEXT NOT NULL,
  atc_code    TEXT,
  synonyms    TEXT[] NOT NULL DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS who_dd_drugs_name_idx ON who_dd_drugs (lower(drug_name));

-- ---------------------------------------------------- updated_at triggers ----
CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END; $$ LANGUAGE plpgsql;

DO $$ BEGIN
  CREATE TRIGGER trg_ae_cases_updated  BEFORE UPDATE ON ae_cases
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TRIGGER trg_ae_fields_updated BEFORE UPDATE ON ae_case_fields
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TRIGGER trg_reports_updated   BEFORE UPDATE ON regulatory_reports
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
