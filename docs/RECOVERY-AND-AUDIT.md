# Recovery and financial audit controls

## Status and scope

v2.5.5 installs append-only application financial history. The automated restore test restores an isolated PGlite test database, including its history and role restrictions. It is **not evidence that a production Supabase backup can be recovered**.

The dashboard inspection on 30 November 2026 found seven completed physical daily backups; the latest was 29 November 2026 20:23:05 UTC (30 November 00:23:05 UAE). An isolated new-project restore was quoted at USD 9.68/month compute plus USD 0 additional disk while the project exists; no paid project was created.

Production recovery remains unverified until an actual backup is restored into an isolated destination and uploaded file contents are recovered. Do not restore over the live project as a test.

## Production recovery exercise

1. In the Supabase project `wkyzpnqremcdmphaqbhu`, open Database → Backups. Record backup timestamps, status, retention and the selected restore point. Confirm database version, extensions and roles. Do not assume a backup exists based on subscription alone.
2. Download a logical backup using the current Supabase backup/restore instructions if a downloadable backup is unavailable. Store encrypted, outside the production project. Do not commit records, credentials or backup archives to this repository or GitHub Actions artifacts.
3. Back up Storage file contents separately, including `legal-documents`, `expense-documents` and `profile-photos`. Database backups contain only object metadata. Record object counts, byte sizes and cryptographic checksums. Include Auth configuration, Edge Function source/configuration and required secrets in the secured recovery inventory.
4. Restore into a fresh isolated Supabase destination with the same required extensions and roles. Disable outgoing emails, notification schedules and webhooks; use test credentials. A paid destination requires the owner's agreement to the quoted cost.
5. Compare each table's row count and deterministic sorted-row checksums against the backup manifest. Validate foreign keys, RLS, triggers and grants. Verify invoices, payments, credits, reversals, allocations and private salary carry-forwards. Compare against the chosen backup point, not a later changing live database.
6. Restore Storage contents and verify every object's checksum. Test signed URL access for authorised users and denial for others.
7. Test administrator, active staff, inactive account and private-ledger owner access. Other administrators must not see the private ledger or its history. Test create/edit/delete audit events using test records in the isolated destination only.
8. Record start/end time, recovery point, recovered-through timestamp, evidence, discrepancies and cleanup. Claim recovery verified only when database, authentication and document tests pass. Never rotate production keys or point the live app to the drill destination.

## Financial history

- `financial_change_history` records source table/record, INSERT/UPDATE/DELETE, old/new JSON values, changed columns, actor UUID/email and time. Source deletion does not cascade into the history.
- Initial snapshots use the distinct `BASELINE` action. Their timestamp is the start of tracking; original historical actors and edits are unknown.
- Covers private sales entries/settings, invoices, payments, credit notes, reversals, allocations, expenses and vendor payments.
- Authenticated clients have SELECT only. Trigger code lives in the non-exposed `shab_audit` schema with a fixed search path and no client EXECUTE privileges.
- Private-ledger history requires its active owner. Firm finance history requires an active administrator. Database operators retain their privileged database access; this is not an externally immutable archive.
- Find private history under My Sales & Commission → Change history. Firm history is under Payments & Invoices → Change history. Refresh after another session changes a record.

## Remaining decisions / external setup

- Confidential documents: owner selected administrators only on 30 November 2026. v2.5.6 applies restrictive document and Storage SELECT/UPDATE/DELETE policies. Staff can upload standard files; confidential uploads require an administrator. Unclassified uploaded objects are readable/removable only by administrators. Failed staff uploads that leave an orphan require administrator cleanup. Existing signed URLs remain valid until expiry (normally five minutes); downloaded copies cannot be recalled.
- Windows signing: obtain a trusted signing identity and configure protected signing credentials. Current installers are unsigned; do not describe them as signed.
- Task email: verify the sending domain/provider and configure server-side credentials, then test deliveries and overdue escalation before enabling the queue. WhatsApp sharing remains manual.
- Moderate tooling advisories: evaluate compatible upstream fixes without downgrading the installer toolchain merely to silence npm audit.

References:
- https://supabase.com/docs/guides/platform/backups
- https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore
- https://supabase.com/docs/guides/storage/security/access-control
