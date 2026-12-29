# Verified work sessions in Payroll V2

This change starts at clock-in. Historical rows keep null intent. The one-argument RPC continues to accept scheduled clock-ins. An old client submitting an unlinked clock-in receives a refresh-and-reselect error. The four-argument overload requires a schedule, prior session or approved VL marker owned by the employee and matching the selected work date. The marker resolves to a leave request. Only a real working schedule can populate schedule_id.

An additional session uses the latest completed session for its work date. A previous date requires a clock-out today or a still-running overnight shift. Unlinked work retains the existing RDOT classification and 1,200-minute work-date overtime cap. V2 uses the existing effective rate with no new multiplier. Paid leave is independent. Combined hours include payable attendance and paid leave. Additional time is part of attendance. Manual payments and Committed Hours are separate.

The V2 session view removes only a sole missing_schedule blocker with validated evidence and approval. The shared readiness view stays intact. V2 pricing and Workforce Committed Hours consume qualifying sessions. Daily snapshots retain all source IDs and blockers. Dated items include only priced IDs. The existing multiple-schedule review still blocks pricing for that date.

## Validation

Use an empty, disposable local database with the current workforce schema and the migration applied. Run `python tests/verified-work-sessions-db.py` with psycopg 3, PGDATABASE starting with `slcs_test_`, and PGUSER, PGPORT and local authentication configured for a fixture owner. The test connects only to loopback. The race commits synthetic rows, so discard the clone afterward. Run `node --test tests/*.test.mjs` and `node tools/build.mjs` from the worktree.

The local PostgreSQL 17 run used synthetic identities, empty reconstruction evidence and stand-ins for hosted services. Before release, check real authenticated PostgREST routing for both signatures and row visibility in staging. Exercise agent, manager and payroll views, including printed employee and admin payslips. Verify no legacy interface or release permission changed.

## Release sequence

1. Verify the branch baseline and capture the existing definitions, owners and grants of the four functions below. The migration checks the exact function bodies and stops on drift.
   - `workforce_clock_in(uuid)`
   - `payroll_v2_get_individual_payslip_data(uuid,uuid)`
   - `payroll_v2_employee_calculation_payload(uuid,uuid)`
   - `payroll_get_expected_committed_hours_summary(uuid,date,date)`
2. Apply only `20261228193000_verified_work_sessions_v2.sql` before the UI. Refresh the PostgREST schema cache and verify old and new RPC routing. Check that authenticated clients cannot write provenance or read the internal view. Submit a null schedule through the old RPC and verify the refresh message and zero new rows. Verify that an open session still clocks out.
3. Release the matching static assets together. Check a fresh preview and its eligible session IDs before any authorized payroll operation. There is no backfill or payroll refresh step.

## Rollback

Pause affected Payroll V2 calculations while switching versions. Restore the prior frontend and keep the one-argument null-request guard active. If the new capture path must be disabled, revoke client execution of the four-argument RPC and refresh the PostgREST schema cache. Existing sessions can still clock out.

Once verified work exists, keep the migrated Payroll V2 readers, readiness view and Committed Hours reader in service. Reverting those readers drops verified unlinked work from live pricing. Preserve the provenance columns, audit records and saved payroll. Verify that previously approved verified minutes still appear in a read-only preview before resuming payroll calculations.

A full reader rollback is safe only if there are no captured verified rows, or while affected calculations are suspended until a verified replacement is in service. Keep the clock-in guard active during either rollback.

## Historical reconciliation

Review original punches, leave approval, review history, saved dated items, manual earnings and actual payout together. A missing schedule, a timestamp and approval cannot establish which button was selected. Keep approved, finalized and paid records frozen. Document any verified net difference through a separately authorized adjustment. The December 20 case already has a USD 32 manual earning. Do not apply another USD 32.

Manual earnings lack a reliable session reference. Recalculation is blocked when approved manual earnings coexist with newly payable minutes on a date with current or previously unlinked attendance. An unrelated bonus can also trigger review. There is no automatic offset, approval override or historical intent inference.
