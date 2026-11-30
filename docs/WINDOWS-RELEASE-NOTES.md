Security and accounting controls release v2.5.6.

- Adds database-backed financial change history with before-and-after values, actor and UAE timestamps.
- Private sales history remains restricted to its owner, including after deletion.
- Firm finance history is available to administrators in Payments & Invoices.
- Restricts confidential documents and their file access to active administrators. Staff uploads remain standard documents.
- Includes isolated regression tests for audit access, tamper prevention and test-database restoration.

Initial snapshots mark when tracking began; historical edits before installation cannot be reconstructed. No balances, salaries or commission calculations are changed. Existing confidential documents are now hidden from staff. Previously issued signed URLs can remain valid until expiry (normally five minutes); downloaded copies cannot be recalled.

Production backup recovery still requires verification of an actual backup and uploaded files. Automatic task email remains disabled pending sender setup; WhatsApp sharing remains manual.
