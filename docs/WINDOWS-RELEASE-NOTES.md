Client portal and Practice Controls rollback — v2.5.19.

- Remove Practice Controls from navigation, case intake and notification integration while preserving records and audit history.
- Add administrator-managed client access, approved case updates, selected document downloads and current invoice summaries.
- Add an independent mobile-friendly client sign-in page and client-view preview.
- Harden thirteen existing finance RPCs to require administrator access before reading or changing financial data.

Requires the client_portal_and_retire_practice_controls migration and client-portal-download Edge Function. No client access or external email is created automatically. No salary or commission calculations changed.
