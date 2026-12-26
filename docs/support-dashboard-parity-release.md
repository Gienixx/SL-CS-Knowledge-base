# Support dashboard parity release

The simplified report export omitted source dimensions and sections. The seven report routes now display the published dashboard documents with their original data, filters, charts, styles, and counting rules. Home and the Analytics overview keep their existing summaries.

The source documents are saved snapshots. This change does not add automatic synchronization. The original hosting preamble and hosting bridge are removed. Dashboard application scripts and datasets are preserved. A content security policy blocks connections, forms, and external scripts. Google font styles and fonts are allowed.

The documents are gzip compressed, encrypted with AES-256-GCM using independent random IVs and report names as authenticated additional data, and bundled only in server functions. The key belongs in the Production-only encrypted SUPPORT_DASHBOARD_KEY setting. The authenticated endpoint retains view_workforce_reports, refuses unsupported reports and methods, and returns private/no-store responses. A sandboxed frame permits scripts and omits same-origin access and top navigation.

Source document SHA-256 values before removal of hosting scripts

- Cashouts `7b0b61cad0af8e353d278ac39a146e59e61a666679f91de36fdb0764fe8b601e`
- Zendesk `a5f297a3347dce14008e902dee55915998c631d8d67123ec9469dbab61b433eb`

Isolated browser validation compared complete visible report containers with the originals. All five Cashouts sections and both Zendesk sections matched exactly. Cashouts app filtering and a combined app/seven-day filter also matched. Source frames rendered in approximately 0.7–1.2 seconds locally. Actual Production timing must be checked after deployment. Gzip transfer preserves the original source compression and frames reuse loaded documents within the page.

Regression protection covers authenticated permissions, method and report restrictions, absent and invalid keys, authenticated document decryption, and frame restrictions. Full CI must execute all database integration tests before merge.

There are no database, attendance, payroll, workforce permissions, or Home layout changes. Existing private summary data remains configured separately. Preview branches do not receive the Production decryption key.

Rollback uses the previous Pages Production deployment and a revert of this PR. The additional encrypted setting may remain unused during rollback. No data migrations or record edits require reversal. Future source refreshes must be captured from an authorized published dashboard, packaged privately with the server key, validated against the originals, and released through the same checks. Never commit plaintext dashboard documents or the key.
