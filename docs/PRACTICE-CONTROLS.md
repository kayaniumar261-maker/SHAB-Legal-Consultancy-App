# Retired in v2.5.19

Practice Controls has been withdrawn at the owner’s request. Historical records are retained. See CLIENT-PORTAL.md for the rollback and replacement. The description below documents v2.5.18 only.

# Practice controls

Internal feature: deadline alerts and acknowledgements, pre-opening conflict screening, document expiry metadata and court workflow checklists.

## Behaviour

- Limitation warnings respect `limitation_warning_enabled`, start 30 days ahead, and escalate to administrators 7 days ahead if unacknowledged. Date-only values use the end of the recorded UAE calendar day; they do not determine a court filing cutoff.
- Hearings respect `reminder_minutes` (24-hour fallback if absent) and escalate in the final hour or shorter configured reminder period. Closed/archived matters and completed/cancelled/adjourned hearings are excluded.
- In-app notifications refresh through the existing notification centre and the new Practice controls page. No email provider or background push is enabled by this feature. The production task email switch was disabled at inspection on 30 December 2026.
- Only the active responsible staff member can acknowledge. The responsible lawyer takes precedence on a case. Owner/date changes invalidate acknowledgement. Administrators continue seeing overdue records even after acknowledgement. Acknowledgement does not complete a task or hearing.
- Document expiry register supports POAs, Emirates IDs, passports and trade licences. Metadata only: no identity-document number or document download access is added. Warnings begin 60 days ahead and unacknowledged items escalate at 7 days. Retirement preserves history; record the replacement separately.
- New cases and party changes are checked in a database trigger, including import/API inserts. Matching is normalized, punctuation-insensitive name containment, not fuzzy identity resolution or legal clearance. Unknown opponents, aliases and related companies still require manual screening. Matches require an administrator's new decision note and are audited atomically with the case save. Service-role jobs without a user identity cannot open cases through this guard.
- Four initial workflow checklists: civil/commercial intake, RDC intake, execution intake and hearing preparation. Staff preview target dates and assignment before creating tasks. A unique case/template/start key prevents retries creating duplicates. All tasks are created in one transaction. Dates are operational targets, not statutory deadline calculations.

## Client portal security review — HOLD

Read-only inspection of production policies on 30 December 2026 found:

1. Cases and clients are readable across the active internal workforce. Active-account restrictive policies prevent outsiders; internal roles are not client-scoped.
2. Invoices require administrator access. Assigning a client this role would expose unrelated financial information.
3. Legal document access requires an active internal account; confidential documents additionally require administrator status. These restrictions must remain.

No client route, invitation, role or storage permission has been enabled. Portal release requires a separate client membership model and explicit published projections for status, approved documents and own invoices. Never expose case notes, staff strategy or unapproved documents. Required tests: client A cannot list/read/download client B data; no access through guessed IDs, joins, search or exports; confidential documents denied; disabled membership immediately denied; signed URLs expire and cannot be renewed after revocation; invitation identity and consent verified. Review download auditing, rate limits and account recovery before external invitations.

## Deployment

Apply the migration and verify grants/RLS before releasing the matching frontend. Existing case-opening clients will receive the administrator-review error for possible conflicts until updated. No existing deadlines, balances, clients or tasks are rewritten. Rollback frontend independently; disable `case_conflict_screen` only as a deliberate operational rollback if legacy clients cannot complete intake. Do not remove acknowledgement, review or workflow history.

## Validation

`node scripts/check-practice-controls.mjs` runs functional Postgres tests for escalation, owner-only acknowledgement, changed dates, closed cases, hearing reminder timing, expiry permissions, conflict enforcement/audit, atomic duplicate prevention, UAE task dates and inactive/anonymous denial. Mobile layout fixtures include the controls page, long names and date/select inputs across phone/tablet/desktop widths and LTR/RTL. Physical iPhone/Android verification remains separate.
