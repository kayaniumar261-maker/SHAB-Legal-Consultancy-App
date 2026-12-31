# Client portal

The administrator workspace is `/client-portal`. The independent client screen is `/portal`.

## Operation

1. Select the client. Verify the recipient's identity and authority, then approve their email. This does not send an email or create staff access.
2. Share the portal link. The recipient creates a password, confirms their email using the existing Supabase email service, and returns to the portal. Existing verified accounts can sign in directly. Email delivery is subject to the configured provider and rate limits.
3. Publish a reviewed case update. Internal case fields, strategies and notes are never copied automatically.
4. Share selected non-confidential documents and issued invoices. Draft invoices and confidential documents cannot be shared. Invoice amounts reflect the live ledger; this is an invoice summary, not a replacement tax invoice PDF.
5. Use Preview client view. Revoke membership, withdraw updates or stop sharing at any time.

## Security boundary

Portal records reside in the non-exposed `shab_private` schema with RLS and no direct table privileges. A security-invoker public RPC calls a narrow private function that authorizes the current user against verified, unbanned, undeleted Auth records and live membership. First use binds an approved email to an immutable user ID. Email changes and deleted/recreated identities cannot inherit an old membership. A client cannot claim permissions through editable metadata or request another client ID.

Clients do not receive active internal application roles. The existing signup flow creates inactive internal access entries. **Do not activate portal clients as staff or use staff invitations.** Existing active staff accounts cannot be added as client recipients. A database trigger also prevents portal identities from being activated as staff by the old invitation or activation flow. Client onboarding uses public signup plus email verification, not the staff invitation path, which activates internal accounts.

Only approved summaries and selected invoice fields are returned. Every document read/download rechecks client ownership, case ownership, confidentiality, archive state and sharing state. Moving a case or document to another client immediately hides its old shared entry. Downloads use an authenticated server proxy with `no-store`, attachment headers and repeated authorization checks; no reusable signed URL is issued. Download authorization is audited and limited to 30 requests/minute (two checks per successful download). Revocation cannot retract a file already downloaded. The portal refreshes access every minute while visible and on manual refresh; existing rendered text may remain until then.

The portal has no uploads, messages, payments or electronic signatures in this release. No clients or publications are enabled automatically. Email receipt, password confirmation and recovery need a real-recipient onboarding check; no external email is sent during deployment verification.

## Pre-release review

Existing raw client/case/task/document tables are gated to active internal users. Invoices are administrator-only. Public views use security_invoker. Thirteen legacy finance SECURITY DEFINER RPCs previously checked only a signed-in identity; this migration adds an administrator check before any data access, matching financial table permissions.

`check-client-portal.mjs` tests client A/B isolation, unknown action rejection, admin-only publishing, verified identity, membership revocation, email recycling, confidential/archived/moved documents, case ownership changes and no raw table permissions. UI/mobile and download proxy checks supplement these database tests.

## Practice Controls rollback

The route, navigation, notification integration and intake conflict UI are removed. The case conflict trigger is disabled; alert, conflict-check and workflow RPC execution and new expiry/acknowledgement/workflow writes are revoked. Previously created tasks, expiry metadata and audit history remain intact. Historical migration tests remain to preserve reproducibility.
