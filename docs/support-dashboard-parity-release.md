# Native support dashboard integration

Analytics report routes mount a site component with one tab bar and normal document scrolling. There is no iframe in the current report view. Shadow DOM scopes report styles and element IDs to prevent interference with the site. The component uses the source dark palette with a black background.

Published dashboard calculations and event handlers are ordinary imported JavaScript functions. They receive the component's scoped DOM and routing interfaces. The component does not evaluate code received from the report API. Source section links update the full Analytics route, and switching sections preserves current report filters. Event handlers are removed when the component is detached.

Data, templates, labels and source styles remain in encrypted server bundles. Original source datasets and calculations are preserved. Source hosting scripts and application comments are excluded. The endpoint retains view_workforce_reports, method and report checks, and private/no-store responses. AES-256-GCM uses independent random IVs and report names as authenticated additional data. SUPPORT_DASHBOARD_KEY remains a Production-only encrypted setting. The native viewer requests layout=component and receives gzip-compressed JSON. Older open pages receive the previous HTML response when they omit this parameter.

Original source SHA-256 values before extraction

- Cashouts 7b0b61cad0af8e353d278ac39a146e59e61a666679f91de36fdb0764fe8b601e
- Zendesk a5f297a3347dce14008e902dee55915998c631d8d67123ec9469dbab61b433eb

Isolated browser comparisons match the complete visible contents of all five Cashouts and both Zendesk sections. App filtering and tab switching preserve source figures. Visual checks confirm a black background, no iframe, and natural component height with visible overflow for document scrolling. Repeat these checks on Production.

Regression protection covers permissions, method and report restrictions, absent and invalid keys, authenticated decryption, native scoping, and Workers response compression. Full CI must execute every database integration test before merge.

Reports remain saved snapshots. Automatic synchronization is not added. Home summaries, workforce permissions, database functions, attendance, payroll and other site modules are unchanged. Preview branches do not receive the Production key.

Rollback uses the previous Pages Production deployment and a revert. The key is unchanged, and previous HTML payloads remain available for compatibility. No migrations or records require reversal. Future source refreshes must be captured from an authorized dashboard, have data and templates extracted privately, be packaged with the server key, and be validated against the originals. Never commit plaintext dashboard data or the key.
