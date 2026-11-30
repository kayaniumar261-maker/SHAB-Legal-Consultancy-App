Security and accounting controls release v2.5.5.

- Adds database-backed financial change history with before-and-after values, actor and UAE timestamps.
- Private sales history remains restricted to its owner, including after deletion.
- Firm finance history is available to administrators in Payments & Invoices.
- Includes isolated regression tests for audit access, tamper prevention and test-database restoration.

Initial snapshots mark when tracking began; historical edits before installation cannot be reconstructed. No balances, salaries, commissions or document permissions are changed.

Production backup recovery still requires verification of an actual backup and uploaded files. Automatic task email remains disabled pending sender setup; WhatsApp sharing remains manual.
