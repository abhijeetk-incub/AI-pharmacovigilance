# Encryption-at-rest configuration (infra)

This file documents how the data volumes are protected at rest. For local
development the volumes are unencrypted Docker named volumes; **any environment
that stores real patient data (PHI/PII) must encrypt these volumes.**

## What holds sensitive data

| Store        | Volume            | Sensitive content                                    |
| ------------ | ----------------- | ---------------------------------------------------- |
| PostgreSQL   | `pv_pgdata`       | Case fields (patient/reporter), narratives, audit    |
| Qdrant       | `pv_qdrant`       | Embedding vectors (de-identified input only)         |
| Doc storage  | host `./.storage` | Uploaded PDFs / scanned forms / audio transcripts    |

## Production requirements

1. **Postgres volume** — back `pv_pgdata` with an encrypted block device:
   - Cloud: encrypted EBS (AWS) / Persistent Disk with CMEK (GCP) / Azure Disk
     Encryption. Enable TLS in transit (`sslmode=require` in `DATABASE_URL`).
   - Self-hosted: LUKS-encrypted volume mounted at the Docker volume path.
2. **Column-level encryption** for the most sensitive ICSR fields is
   recommended in addition to volume encryption (e.g. `pgcrypto`), so a DB
   dump alone does not expose patient identifiers.
3. **Document storage** — use an S3-compatible bucket with SSE-KMS (set
   `DOC_STORAGE_DRIVER=s3`); the local disk driver is dev-only.
4. **Backups** — encrypt backups with a separate key; never store backups in
   an unencrypted bucket.
5. **Key management** — keys live in a KMS/secrets manager, never in `.env`
   files or images.

See `SECURITY.md` at the repo root for the full compliance summary.
