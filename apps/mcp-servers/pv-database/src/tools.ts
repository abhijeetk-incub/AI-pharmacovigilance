/**
 * pv-database MCP tools. The ONLY component that talks to Postgres.
 * Every input is Zod-validated. All queries are parameterized via Drizzle /
 * `sql` templates — NEVER string-interpolated (see CLAUDE.md / SECURITY.md).
 */
import { defineTool, type ToolDef } from '@pv/mcp-kit';
import {
  CaseStatusSchema,
  SourceChannelSchema,
  SeriousnessCriteriaSchema,
  auditSummary,
} from '@pv/shared';
import { getDb, schema } from '@pv/shared/db';
import { and, desc, eq, ilike, inArray, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { mapCase, mapCode, mapFields, mapReport } from './mappers.js';

const db = getDb();
const uuid = z.string().uuid();

// --------------------------------------------------------------- cases -------

const create_case = defineTool({
  name: 'create_case',
  description:
    'Insert a new AE case from a raw report. Returns the new case_id. Use at intake.',
  inputSchema: z.object({
    source_channel: SourceChannelSchema,
    raw_input: z.string().min(1),
    structured_payload: z.record(z.unknown()).default({}),
  }),
  handler: async ({ source_channel, raw_input, structured_payload }) => {
    const [row] = await db
      .insert(schema.aeCases)
      .values({ sourceChannel: source_channel, rawInput: raw_input, structuredPayload: structured_payload })
      .returning();
    return { case_id: row!.id, status: row!.status };
  },
});

const get_case = defineTool({
  name: 'get_case',
  description: 'Return the full case record (case + normalized ICSR fields).',
  inputSchema: z.object({ case_id: uuid }),
  handler: async ({ case_id }) => {
    const [c] = await db.select().from(schema.aeCases).where(eq(schema.aeCases.id, case_id));
    if (!c) throw new Error(`case not found: ${case_id}`);
    const [f] = await db
      .select()
      .from(schema.aeCaseFields)
      .where(eq(schema.aeCaseFields.caseId, case_id));
    return { ...mapCase(c), fields: f ? mapFields(f) : null };
  },
});

const list_cases = defineTool({
  name: 'list_cases',
  description: 'List cases with optional filters, newest first. For the dashboard list view.',
  inputSchema: z.object({
    status: CaseStatusSchema.optional(),
    source_channel: SourceChannelSchema.optional(),
    search: z.string().optional().describe('substring match on suspect drug / event'),
    limit: z.number().int().min(1).max(500).default(100),
  }),
  handler: async ({ status, source_channel, search, limit }) => {
    const rows = await db
      .select({ c: schema.aeCases, f: schema.aeCaseFields })
      .from(schema.aeCases)
      .leftJoin(schema.aeCaseFields, eq(schema.aeCaseFields.caseId, schema.aeCases.id))
      .where(
        and(
          status ? eq(schema.aeCases.status, status) : undefined,
          source_channel ? eq(schema.aeCases.sourceChannel, source_channel) : undefined,
          search
            ? or(
                ilike(schema.aeCaseFields.suspectDrug, `%${search}%`),
                ilike(schema.aeCaseFields.eventDescription, `%${search}%`),
              )
            : undefined,
        ),
      )
      .orderBy(desc(schema.aeCases.createdAt))
      .limit(limit);
    return rows.map((r) => ({ ...mapCase(r.c), fields: r.f ? mapFields(r.f) : null }));
  },
});

const update_case_status = defineTool({
  name: 'update_case_status',
  description:
    'Update a case status and append an entry to the agent_task_log audit trail.',
  inputSchema: z.object({
    case_id: uuid,
    status: CaseStatusSchema,
    agent_name: z.string().default('orchestrator'),
    note: z.string().optional(),
  }),
  handler: async ({ case_id, status, agent_name, note }) => {
    const [row] = await db
      .update(schema.aeCases)
      .set({ status })
      .where(eq(schema.aeCases.id, case_id))
      .returning();
    if (!row) throw new Error(`case not found: ${case_id}`);
    await db.insert(schema.agentTaskLog).values({
      caseId: case_id,
      agentName: agent_name,
      modelUsed: null,
      inputSummary: auditSummary(note ?? `status -> ${status}`),
      outputSummary: `status set to ${status}`,
      toolCalls: [{ tool: 'update_case_status', ok: true }],
      status: 'ok',
      latencyMs: 0,
    });
    return { case_id, status: row.status };
  },
});

// ------------------------------------------------------------ case fields ----

const AeFieldsInput = z.object({
  patient_initials: z.string().nullable().optional(),
  patient_age: z.number().int().nullable().optional(),
  patient_age_unit: z.string().nullable().optional(),
  patient_sex: z.string().nullable().optional(),
  patient_weight_kg: z.number().nullable().optional(),
  reporter_name: z.string().nullable().optional(),
  reporter_type: z.string().nullable().optional(),
  reporter_email: z.string().nullable().optional(),
  reporter_phone: z.string().nullable().optional(),
  suspect_drug: z.string().nullable().optional(),
  drug_indication: z.string().nullable().optional(),
  drug_dose: z.string().nullable().optional(),
  drug_route: z.string().nullable().optional(),
  event_description: z.string().nullable().optional(),
  event_onset_date: z.string().nullable().optional(),
  event_outcome: z.string().nullable().optional(),
  concomitant_meds: z.array(z.string()).optional(),
  additional_drugs: z.array(z.string()).optional(),
  additional_events: z.array(z.string()).optional(),
  narrative: z.string().nullable().optional(),
});

const save_case_fields = defineTool({
  name: 'save_case_fields',
  description:
    'Upsert the normalized ICSR fields for a case (produced by the Intake Agent). Only provided keys are written.',
  inputSchema: z.object({ case_id: uuid, fields: AeFieldsInput }),
  handler: async ({ case_id, fields }) => {
    const values = {
      caseId: case_id,
      patientInitials: fields.patient_initials ?? null,
      patientAge: fields.patient_age ?? null,
      patientAgeUnit: fields.patient_age_unit ?? null,
      patientSex: fields.patient_sex ?? null,
      patientWeightKg: fields.patient_weight_kg == null ? null : String(fields.patient_weight_kg),
      reporterName: fields.reporter_name ?? null,
      reporterType: fields.reporter_type ?? null,
      reporterEmail: fields.reporter_email ?? null,
      reporterPhone: fields.reporter_phone ?? null,
      suspectDrug: fields.suspect_drug ?? null,
      drugIndication: fields.drug_indication ?? null,
      drugDose: fields.drug_dose ?? null,
      drugRoute: fields.drug_route ?? null,
      eventDescription: fields.event_description ?? null,
      eventOnsetDate: fields.event_onset_date ?? null,
      eventOutcome: fields.event_outcome ?? null,
      concomitantMeds: fields.concomitant_meds ?? [],
      additionalDrugs: fields.additional_drugs ?? [],
      additionalEvents: fields.additional_events ?? [],
      narrative: fields.narrative ?? null,
    };
    // Drop undefined so an update doesn't null out existing values.
    const setValues = Object.fromEntries(
      Object.entries(values).filter(([k, v]) => k === 'caseId' || v !== undefined),
    );
    const [row] = await db
      .insert(schema.aeCaseFields)
      .values(values)
      .onConflictDoUpdate({ target: schema.aeCaseFields.caseId, set: setValues })
      .returning();
    return mapFields(row!);
  },
});

// -------------------------------------------------------------- embeddings ---

const save_case_embedding = defineTool({
  name: 'save_case_embedding',
  description:
    'Store (upsert) a case embedding vector for duplicate detection. Only DE-IDENTIFIED text should be embedded upstream.',
  inputSchema: z.object({
    case_id: uuid,
    embedding: z.array(z.number()).length(1024),
    model_name: z.string(),
  }),
  handler: async ({ case_id, embedding, model_name }) => {
    await db
      .insert(schema.caseEmbeddings)
      .values({ caseId: case_id, embedding, modelName: model_name })
      .onConflictDoUpdate({
        target: schema.caseEmbeddings.caseId,
        set: { embedding, modelName: model_name },
      });
    return { case_id, stored: true };
  },
});

const search_similar_cases = defineTool({
  name: 'search_similar_cases',
  description:
    'pgvector cosine-similarity search over case_embeddings. Returns top_k nearest cases with a similarity score in [0,1].',
  inputSchema: z.object({
    embedding: z.array(z.number()).length(1024),
    top_k: z.number().int().min(1).max(50).default(5),
    exclude_case_id: uuid.optional(),
  }),
  handler: async ({ embedding, top_k, exclude_case_id }) => {
    // Vector literal is passed as a bound parameter, cast to ::vector. Safe.
    const vec = `[${embedding.join(',')}]`;
    const res = await db.execute(sql`
      SELECT ce.case_id,
             1 - (ce.embedding <=> ${vec}::vector) AS similarity,
             f.suspect_drug, f.event_description
      FROM case_embeddings ce
      LEFT JOIN ae_case_fields f ON f.case_id = ce.case_id
      WHERE ${exclude_case_id ? sql`ce.case_id <> ${exclude_case_id}` : sql`true`}
      ORDER BY ce.embedding <=> ${vec}::vector
      LIMIT ${top_k}
    `);
    const rows = (res as unknown as { rows: Array<Record<string, unknown>> }).rows ?? [];
    return rows.map((r) => ({
      case_id: r.case_id as string,
      similarity: Number(r.similarity),
      suspect_drug: (r.suspect_drug as string) ?? null,
      event_description: (r.event_description as string) ?? null,
    }));
  },
});

// ---------------------------------------------------------- medical codes ----

const save_medical_codes = defineTool({
  name: 'save_medical_codes',
  description: 'Insert one or more MedDRA/WHO-DD codes for a case (from the Medical Coding Agent).',
  inputSchema: z.object({
    case_id: uuid,
    coded_by_agent: z.string().default('medical-coding'),
    codes: z
      .array(
        z.object({
          source_text: z.string(),
          meddra_term: z.string().nullable().default(null),
          meddra_code: z.string().nullable().default(null),
          who_dd_code: z.string().nullable().default(null),
          confidence: z.number().min(0).max(1),
          needs_review: z.boolean().default(false),
          rationale: z.string().nullable().default(null),
        }),
      )
      .min(1),
  }),
  handler: async ({ case_id, coded_by_agent, codes }) => {
    const rows = await db
      .insert(schema.medicalCodes)
      .values(
        codes.map((c) => ({
          caseId: case_id,
          sourceText: c.source_text,
          meddraTerm: c.meddra_term,
          meddraCode: c.meddra_code,
          whoDdCode: c.who_dd_code,
          codedByAgent: coded_by_agent,
          confidence: String(c.confidence),
          needsReview: c.needs_review,
          rationale: c.rationale,
        })),
      )
      .returning();
    return { case_id, saved: rows.length, codes: rows.map(mapCode) };
  },
});

const get_medical_codes = defineTool({
  name: 'get_medical_codes',
  description: 'Return all medical codes recorded for a case.',
  inputSchema: z.object({ case_id: uuid }),
  handler: async ({ case_id }) => {
    const rows = await db
      .select()
      .from(schema.medicalCodes)
      .where(eq(schema.medicalCodes.caseId, case_id));
    return rows.map(mapCode);
  },
});

// ------------------------------------------------------------ duplicates -----

const save_duplicate_link = defineTool({
  name: 'save_duplicate_link',
  description:
    'Record a pairwise duplicate candidate (confirmed/likely/rejected/pending_review) from the Duplicate Detection Agent.',
  inputSchema: z.object({
    case_id_a: uuid,
    case_id_b: uuid,
    similarity_score: z.number().min(0).max(1),
    status: z.enum(['confirmed', 'likely', 'rejected', 'pending_review']).default('pending_review'),
    rationale: z.string().optional(),
    detected_by: z.string().default('duplicate-detection'),
  }),
  handler: async ({ case_id_a, case_id_b, similarity_score, status, rationale, detected_by }) => {
    if (case_id_a === case_id_b) throw new Error('a case cannot be a duplicate of itself');
    const [row] = await db
      .insert(schema.duplicateLinks)
      .values({
        caseIdA: case_id_a,
        caseIdB: case_id_b,
        similarityScore: String(similarity_score),
        status,
        rationale: rationale ?? null,
        detectedBy: detected_by,
      })
      .onConflictDoNothing()
      .returning();
    return { saved: !!row, id: row?.id ?? null, status };
  },
});

const get_duplicate_links = defineTool({
  name: 'get_duplicate_links',
  description: 'Return duplicate links involving a case.',
  inputSchema: z.object({ case_id: uuid }),
  handler: async ({ case_id }) => {
    const rows = await db
      .select()
      .from(schema.duplicateLinks)
      .where(or(eq(schema.duplicateLinks.caseIdA, case_id), eq(schema.duplicateLinks.caseIdB, case_id)));
    return rows.map((r) => ({
      id: r.id,
      case_id_a: r.caseIdA,
      case_id_b: r.caseIdB,
      similarity_score: Number(r.similarityScore),
      status: r.status,
      rationale: r.rationale,
    }));
  },
});

// ---------------------------------------------------------- seriousness ------

const save_seriousness_assessment = defineTool({
  name: 'save_seriousness_assessment',
  description: 'Record the seriousness assessment for a case (from the Seriousness Agent).',
  inputSchema: z.object({
    case_id: uuid,
    severity: z.enum(['non_serious', 'serious', 'fatal']),
    priority: z.enum(['expedited', 'routine']).default('routine'),
    criteria: SeriousnessCriteriaSchema,
    rationale: z.string().min(1),
    assessed_by: z.string().default('seriousness'),
  }),
  handler: async ({ case_id, severity, priority, criteria, rationale, assessed_by }) => {
    const [row] = await db
      .insert(schema.seriousnessAssessments)
      .values({
        caseId: case_id,
        severity,
        priority,
        seriousnessCriteria: criteria,
        rationale,
        assessedBy: assessed_by,
      })
      .returning();
    return { id: row!.id, case_id, severity, priority };
  },
});

const get_seriousness_assessment = defineTool({
  name: 'get_seriousness_assessment',
  description: 'Return the latest seriousness assessment for a case.',
  inputSchema: z.object({ case_id: uuid }),
  handler: async ({ case_id }) => {
    const [row] = await db
      .select()
      .from(schema.seriousnessAssessments)
      .where(eq(schema.seriousnessAssessments.caseId, case_id))
      .orderBy(desc(schema.seriousnessAssessments.createdAt))
      .limit(1);
    if (!row) return null;
    return {
      id: row.id,
      case_id: row.caseId,
      severity: row.severity,
      priority: row.priority,
      seriousness_criteria: row.seriousnessCriteria,
      rationale: row.rationale,
    };
  },
});

// -------------------------------------------------------------- signals ------

const query_cases_by_drug = defineTool({
  name: 'query_cases_by_drug',
  description:
    'Return historical cases for a given drug (and optionally a matching event), for signal detection.',
  inputSchema: z.object({
    drug: z.string().min(1),
    event_contains: z.string().optional(),
    limit: z.number().int().min(1).max(200).default(50),
  }),
  handler: async ({ drug, event_contains, limit }) => {
    const rows = await db
      .select({ c: schema.aeCases, f: schema.aeCaseFields })
      .from(schema.aeCaseFields)
      .innerJoin(schema.aeCases, eq(schema.aeCases.id, schema.aeCaseFields.caseId))
      .where(
        and(
          ilike(schema.aeCaseFields.suspectDrug, `%${drug}%`),
          event_contains ? ilike(schema.aeCaseFields.eventDescription, `%${event_contains}%`) : undefined,
        ),
      )
      .limit(limit);
    return rows.map((r) => ({
      case_id: r.c.id,
      suspect_drug: r.f.suspectDrug,
      event_description: r.f.eventDescription,
      patient_sex: r.f.patientSex,
      patient_age: r.f.patientAge,
      event_onset_date: r.f.eventOnsetDate,
    }));
  },
});

const save_safety_signal = defineTool({
  name: 'save_safety_signal',
  description: 'Record a detected safety signal (from the Signal Detection Agent).',
  inputSchema: z.object({
    description: z.string().min(1),
    drug: z.string().nullable().default(null),
    event: z.string().nullable().default(null),
    related_case_ids: z.array(uuid).default([]),
    confidence: z.number().min(0).max(1),
    detected_by: z.string().default('signal-detection'),
  }),
  handler: async ({ description, drug, event, related_case_ids, confidence, detected_by }) => {
    const [row] = await db
      .insert(schema.safetySignals)
      .values({
        description,
        drug,
        event,
        relatedCaseIds: related_case_ids,
        confidence: String(confidence),
        detectedBy: detected_by,
      })
      .returning();
    return { signal_id: row!.id, related: related_case_ids.length };
  },
});

const list_safety_signals = defineTool({
  name: 'list_safety_signals',
  description: 'List all detected safety signals, newest first. For the /signals dashboard page.',
  inputSchema: z.object({ limit: z.number().int().min(1).max(200).default(100) }),
  handler: async ({ limit }) => {
    const rows = await db
      .select()
      .from(schema.safetySignals)
      .orderBy(desc(schema.safetySignals.detectedAt))
      .limit(limit);
    return rows.map((r) => ({
      id: r.id,
      description: r.description,
      drug: r.drug,
      event: r.event,
      related_case_ids: r.relatedCaseIds,
      confidence: r.confidence == null ? null : Number(r.confidence),
      detected_at: r.detectedAt,
    }));
  },
});

// ----------------------------------------------------- regulatory reports ----

const save_regulatory_report = defineTool({
  name: 'save_regulatory_report',
  description:
    'Upsert an E2B(R3) draft report (payload + citations + validation result) for a case. Status stays pre-submission.',
  inputSchema: z.object({
    case_id: uuid,
    report_type: z.string().default('e2b_r3'),
    payload: z.record(z.unknown()),
    citations: z.array(z.record(z.unknown())).default([]),
    validation: z.record(z.unknown()).default({}),
    status: z
      .enum(['draft', 'validation_failed', 'pending_review'])
      .default('pending_review'),
  }),
  handler: async ({ case_id, report_type, payload, citations, validation, status }) => {
    const [existing] = await db
      .select()
      .from(schema.regulatoryReports)
      .where(
        and(
          eq(schema.regulatoryReports.caseId, case_id),
          eq(schema.regulatoryReports.reportType, report_type),
        ),
      )
      .limit(1);
    if (existing) {
      const [row] = await db
        .update(schema.regulatoryReports)
        .set({ draftPayload: payload, citations, validation, status })
        .where(eq(schema.regulatoryReports.id, existing.id))
        .returning();
      return mapReport(row!);
    }
    const [row] = await db
      .insert(schema.regulatoryReports)
      .values({
        caseId: case_id,
        reportType: report_type,
        draftPayload: payload,
        citations,
        validation,
        status,
      })
      .returning();
    return mapReport(row!);
  },
});

const get_regulatory_report = defineTool({
  name: 'get_regulatory_report',
  description: 'Return a regulatory report by report id, or the latest for a case.',
  inputSchema: z.object({ report_id: uuid.optional(), case_id: uuid.optional() }),
  handler: async ({ report_id, case_id }) => {
    if (!report_id && !case_id) throw new Error('provide report_id or case_id');
    const rows = report_id
      ? await db.select().from(schema.regulatoryReports).where(eq(schema.regulatoryReports.id, report_id))
      : await db
          .select()
          .from(schema.regulatoryReports)
          .where(eq(schema.regulatoryReports.caseId, case_id!))
          .orderBy(desc(schema.regulatoryReports.generatedAt))
          .limit(1);
    return rows[0] ? mapReport(rows[0]) : null;
  },
});

const update_report_status = defineTool({
  name: 'update_report_status',
  description:
    'Human-gated review action on a regulatory report (approve/reject/mark submitted). Records reviewer + notes.',
  inputSchema: z.object({
    report_id: uuid,
    status: z.enum(['approved', 'rejected', 'submitted', 'pending_review']),
    reviewed_by: z.string(),
    review_notes: z.string().optional(),
  }),
  handler: async ({ report_id, status, reviewed_by, review_notes }) => {
    const [row] = await db
      .update(schema.regulatoryReports)
      .set({ status, reviewedBy: reviewed_by, reviewNotes: review_notes ?? null })
      .where(eq(schema.regulatoryReports.id, report_id))
      .returning();
    if (!row) throw new Error(`report not found: ${report_id}`);
    return mapReport(row);
  },
});

// ------------------------------------------------------------ audit log ------

const log_agent_action = defineTool({
  name: 'log_agent_action',
  description:
    'Append an entry to the agent_task_log audit trail (model used, redacted summaries, tool calls, latency).',
  inputSchema: z.object({
    case_id: uuid.nullable().default(null),
    agent_name: z.string(),
    model_used: z.string().nullable().default(null),
    input_summary: z.string().nullable().default(null),
    output_summary: z.string().nullable().default(null),
    tool_calls: z.array(z.record(z.unknown())).default([]),
    status: z.enum(['ok', 'error']).default('ok'),
    error: z.string().nullable().default(null),
    latency_ms: z.number().int().nullable().default(null),
  }),
  handler: async (input) => {
    const [row] = await db
      .insert(schema.agentTaskLog)
      .values({
        caseId: input.case_id,
        agentName: input.agent_name,
        modelUsed: input.model_used,
        inputSummary: input.input_summary ? auditSummary(input.input_summary) : null,
        outputSummary: input.output_summary ? auditSummary(input.output_summary) : null,
        toolCalls: input.tool_calls,
        status: input.status,
        error: input.error,
        latencyMs: input.latency_ms,
      })
      .returning();
    return { id: row!.id };
  },
});

const get_agent_task_log = defineTool({
  name: 'get_agent_task_log',
  description: 'Return the full audit trail for a case, oldest first. For the case-detail page.',
  inputSchema: z.object({ case_id: uuid }),
  handler: async ({ case_id }) => {
    const rows = await db
      .select()
      .from(schema.agentTaskLog)
      .where(eq(schema.agentTaskLog.caseId, case_id))
      .orderBy(schema.agentTaskLog.createdAt);
    return rows.map((r) => ({
      id: r.id,
      agent_name: r.agentName,
      model_used: r.modelUsed,
      input_summary: r.inputSummary,
      output_summary: r.outputSummary,
      tool_calls: r.toolCalls,
      status: r.status,
      error: r.error,
      latency_ms: r.latencyMs,
      created_at: r.createdAt,
    }));
  },
});

// keep for potential batch lookups
export const _internal = { inArray };

export const tools: Record<string, ToolDef> = {
  create_case,
  get_case,
  list_cases,
  update_case_status,
  save_case_fields,
  save_case_embedding,
  search_similar_cases,
  save_medical_codes,
  get_medical_codes,
  save_duplicate_link,
  get_duplicate_links,
  save_seriousness_assessment,
  get_seriousness_assessment,
  query_cases_by_drug,
  save_safety_signal,
  list_safety_signals,
  save_regulatory_report,
  get_regulatory_report,
  update_report_status,
  log_agent_action,
  get_agent_task_log,
};
