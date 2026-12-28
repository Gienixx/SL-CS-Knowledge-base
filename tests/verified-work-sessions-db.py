"""Run with psycopg 3 against a disposable, empty migrated local PostgreSQL clone.
Set PGDATABASE=slcs_test_<unique name>, PGUSER, PGPORT and normal local PG auth.
The race commits synthetic fixtures. Discard the database after this run.
"""

import os
import threading
import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
import psycopg

if not os.environ.get("PGDATABASE", "").startswith("slcs_test_") or not __debug__:
    raise RuntimeError("Use a disposable slcs_test_ database with assertions enabled")


def connect():
    return psycopg.connect(
        host="127.0.0.1",
        hostaddr="127.0.0.1",
        autocommit=True,
        options="-c statement_timeout=15000",
    )


c = connect()

user = str(uuid.uuid4())
admin = str(uuid.uuid4())


def one(q, *args):
    return c.execute(q, args).fetchone()[0]


def login(uid):
    one("select set_config('request.jwt.claim.sub',%s,false)", uid)


def seed():
    for uid, is_agent in [(user, True), (admin, False)]:
        email = uid + "@example.invalid"
        c.execute("insert into auth.users(id,email) values(%s,%s)", (uid, email))
        c.execute(
            """insert into profiles(user_id,email,employee_id,full_name,base_role,is_agent,employment_status,onboarding_status,is_payroll_eligible)
  values(%s,%s,%s,'Session test',%s,%s,'active','active',%s)""",
            (
                uid,
                email,
                "SL-" + uid[:8].upper(),
                "agent" if is_agent else "admin",
                is_agent,
                is_agent,
            ),
        )
    login(admin)
    for key in ["create_payroll", "approve_attendance", "review_payroll"]:
        c.execute(
            "insert into user_permissions(user_id,permission_key,is_granted) values(%s,%s,true) on conflict(user_id,permission_key) do update set is_granted=true",
            (admin, key),
        )
    c.execute(
        "insert into agent_rates(employee_id,effective_date,hourly_rate,currency_code,rate_change_reason) values(%s,%s,3.20,'USD','test fixture')",
        (user, today),
    )
    period = one(
        "insert into payroll_v2_periods(period_start,period_end,payment_date,created_by) values(%s,%s,%s,%s) returning id",
        today,
        today,
        today,
        admin,
    )
    login(user)
    return period


today = one("select (now() at time zone 'America/New_York')::date")

if one(
    "select exists(select from profiles) or exists(select from payroll_v2_periods)"
) or not one("select current_database() like 'slcs_test_%%'"):
    raise RuntimeError("Requires an empty local fixture database")


def leave():
    login(admin)
    ref = one(
        """insert into leave_requests(user_id,leave_type,start_date,end_date,reason,status,reviewed_by,reviewed_at)
 values(%s,'incentive_vl',%s,%s,'fixture','approved',%s,now()) returning id""",
        user,
        today,
        today,
        admin,
    )
    marker = one(
        "select id from work_schedules where user_id=%s and shift_date=%s and is_leave",
        user,
        today,
    )
    login(user)
    return marker, ref


def clock(kind, ctx=None, sid=None, date=None):
    c.execute("set local role authenticated")
    result = one(
        "select to_jsonb(r) from workforce_clock_in(%s,%s,%s,%s) r",
        sid,
        date or today,
        kind,
        ctx,
    )
    c.execute("reset role")
    return result


def calc():
    login(admin)
    return one("select payroll_v2_employee_calculation_payload(%s,%s)", period, user)


def finish(row, minutes, approve=True, offset=0):
    login(admin)
    c.execute(
        """update attendance set clock_out=statement_timestamp(),
 billed_clock_in=statement_timestamp()-(%s * interval '1 minute'),billed_clock_out=statement_timestamp()-(%s * interval '1 minute') where id=%s""",
        (minutes + offset, offset, row["id"]),
    )
    one("select workforce_recalculate_attendance(%s)", row["id"])
    if approve:
        one("select workforce_review_attendance(%s,'approved','fixture')", row["id"])
    login(user)


def rejected(fn, phrase):
    try:
        with c.transaction():
            fn()
    except psycopg.Error as error:
        assert phrase.lower() in str(error).lower(), error
    else:
        raise AssertionError(f"Expected rejection: {phrase}")


def shift(planned=480, date=None, seq=1):
    return one(
        """insert into work_schedules(user_id,shift_date,shift_sequence,status,planned_paid_minutes)
 values(%s,%s,%s,'published',%s) returning id""",
        user,
        date or today,
        seq,
        planned,
    )


def check(fn):
    global period
    with c.transaction(force_rollback=True):
        period = seed()
        fn()
    print("PASS", fn.__name__)


@check
def leave_and_approved_work():
    marker, ref = leave()
    r = clock("work_on_vl", marker)
    assert r["schedule_id"] is None and r["work_leave_request_id"] == str(ref)
    assert one(
        "select exists(select from workforce_audit_logs where entity_id=%s and actor_user_id=%s and action='insert' and after_data->>'work_intent'='work_on_vl')",
        r["id"],
        user,
    )
    finish(r, 600)
    a = calc()
    d = a["daily_breakdown"][0]
    assert (
        d["payable_minutes"],
        d["additional_minutes"],
        d["attendance_amount"],
        d["leave_minutes"],
        d["leave_amount"],
        d["total_amount"],
    ) == (600, 600, 32, 480, 25.6, 57.6)
    assert d["payable_minutes"] + d["leave_minutes"] == 1080
    assert (
        one(
            "select payroll_v2_get_individual_payslip_data(%s,%s)->'leave'->0->>'paid_minutes'",
            period,
            user,
        )
        == "480"
    )
    one("select payroll_v2_calculate_employee(%s,%s)", period, user)
    assert one(
        "select classification='Work on VL' and additional_minutes=600 and payable_minutes=600 from payroll_v2_attendance_snapshots"
    )
    rec = one("select id from payroll_v2_records")
    one("select payroll_v2_approve_employee(%s)", rec)
    before = one(
        "select calculation_snapshot from payroll_v2_records where status='approved'"
    )
    rejected(
        lambda: one(
            "select payroll_v2_recalculate_employee(%s,%s,'regression check')",
            rec,
            "0" * 32,
        ),
        "unapproved",
    )
    assert before == one(
        "select calculation_snapshot from payroll_v2_records where status='approved'"
    )
    for actor, fn in [
        (admin, "payroll_v2_get_admin_completed_payslip"),
        (user, "payroll_v2_get_my_payslip"),
    ]:
        login(actor)
        slip = one(f"select {fn}(%s)", rec)
        assert {i["item_type"]: i["minutes"] for i in slip["items"]} == {
            "paid_leave": 480,
            "attendance": 600,
        }
        assert (
            slip["attendance_snapshots"][0]["additional_minutes"] == 600
            and slip["totals"]["gross_pay"] == 57.6
        )
    login(admin)
    one(
        "insert into user_permissions(user_id,permission_key,is_granted) values(%s,'finalize_payroll',true) on conflict(user_id,permission_key) do update set is_granted=true returning user_id",
        admin,
    )
    one("select payroll_v2_finalize_employee(%s)", rec)
    assert one("select status='finalized' from payroll_v2_records")

    frozen = one("select calculation_snapshot from payroll_v2_records")
    rejected(
        lambda: one(
            "select payroll_v2_recalculate_employee(%s,%s,'regression check')",
            rec,
            "0" * 32,
        ),
        "unapproved",
    )
    assert frozen == one("select calculation_snapshot from payroll_v2_records")


def historical_unlinked():
    punch = one(
        """insert into attendance (user_id,work_date,clock_in,attendance_status,review_status)
           values (%s,%s,now(),'present','pending') returning id""",
        user, today,
    )
    return {"id": str(punch)}


@check
def old_rpc_and_unexplained_work():
    leave()
    for call in ("workforce_clock_in(null)", "workforce_clock_in()"):
        c.execute("set local role authenticated")
        rejected(lambda: one(f"select id from {call}"), "Refresh Attendance")
        c.execute("reset role")
    assert one("select count(*) from attendance") == 0
    r = historical_unlinked()
    finish(r, 600)
    a = calc()
    assert a["total_payable_minutes"] == 0 and a["gross_pay"] == 25.6
    assert any(x["code"] == "missing_schedule" for x in a["blockers"])
    login(user)
    rejected(lambda: clock("additional", r["id"]), "latest completed")


@check
def early_logout_pending_and_multiple_sessions():
    r = clock("scheduled", sid=shift())
    finish(r, 180, offset=120)
    s = clock("additional", r["id"])
    assert s["origin_attendance_id"] == r["id"]
    finish(s, 45, False, offset=60)
    a = calc()
    assert a["total_payable_minutes"] == 180 and a["daily_breakdown"][0][
        "source_attendance_ids"
    ] == [r["id"]]
    assert any(x["code"] == "review_required" for x in a["blockers"])
    one("select workforce_review_attendance(%s,'approved','fixture')", s["id"])
    login(user)
    rejected(lambda: clock("additional", r["id"]), "latest completed")
    extra = clock("additional", s["id"])
    finish(extra, 30)
    d = calc()["daily_breakdown"][0]
    # Neither the 15 nor the 30 minute gap is payable.
    assert (d["regular_minutes"], d["additional_minutes"], d["payable_minutes"]) == (
        180,
        75,
        255,
    )
    assert len(d["source_attendance_ids"]) == 3


@check
def completed_shift_and_unexplained_extra():
    sid = shift()
    r = one("select to_jsonb(a) from workforce_clock_in(%s) a", sid)
    finish(r, 480, offset=150)
    extra = clock("additional", r["id"])
    finish(extra, 60, offset=60)
    unexplained = historical_unlinked()
    finish(unexplained, 30)
    a = calc()
    assert a["total_payable_minutes"] == 540 and a["gross_pay"] == 28.8
    assert any(x["code"] == "missing_schedule" for x in a["blockers"])
    one("select payroll_v2_calculate_employee(%s,%s)", period, user)
    assert one(
        "select payable_minutes=540 and payroll_readiness_state='Blocked' and cardinality(source_attendance_ids)=3 from payroll_v2_attendance_snapshots"
    )
    assert one(
        "select minutes=540 and jsonb_array_length(metadata->'source_attendance_ids')=2 from payroll_v2_items where item_type='attendance'"
    )


@check
def half_day():
    login(admin)
    sid = one(
        """insert into work_schedules(user_id,shift_date,status,shift_start,shift_end)
 select %s,%s,'published',t,t+interval '8 hours' from (select greatest(date_trunc('hour',now())-interval '5 hours',%s::date::timestamp at time zone 'America/New_York') t) s returning id""",
        user,
        today,
        today,
    )
    ref = one(
        """insert into leave_requests(user_id,leave_type,start_date,end_date,reason,status,reviewed_by,reviewed_at,leave_duration,leave_half,
 requested_schedule_id,requested_schedule_start,requested_schedule_end,requested_schedule_timezone,requested_leave_start,requested_leave_end,requested_leave_minutes)
 select user_id,'incentive_vl',shift_date,shift_date,'test','approved',%s,now(),'half_day','first',id,shift_start,shift_end,timezone,shift_start,shift_start+interval '4 hours',240 from work_schedules where id=%s returning id""",
        admin,
        sid,
    )
    login(user)

    marker = one("select id from work_schedules where is_leave")
    rejected(lambda: clock("work_on_vl", marker), "takes precedence")
    r = clock("scheduled", sid=sid)
    finish(r, 60)
    d = calc()["daily_breakdown"][0]
    assert d["leave_minutes"] == 240 and d["payable_minutes"] == 60
    assert (
        one(
            "select payroll_v2_get_individual_payslip_data(%s,%s)->'leave'->0->>'paid_minutes'",
            period,
            user,
        )
        == "240"
    )


@check
def rest_day_and_stale_chooser():
    r = clock("scheduled", sid=shift())
    finish(r, 60, offset=180)
    sid = one(
        """insert into work_schedules(user_id,shift_date,shift_sequence,status,is_rest_day)
 values(%s,%s,2,'published',true) returning id""",
        user,
        today,
    )
    rejected(lambda: clock("additional", r["id"]), "takes precedence")
    rejected(lambda: clock("scheduled", sid=sid), "selection")
    s = clock("rest_day", sid=sid)
    finish(s, 120)
    assert one(
        "select rest_day_overtime_minutes=120 and regular_minutes=0 from attendance where id=%s",
        s["id"],
    )
    assert any(
        x["code"] == "multiple_schedules_on_work_date" for x in calc()["blockers"]
    )


@check
def overnight():
    yesterday = today - timedelta(days=1)
    sid = one(
        """insert into work_schedules(user_id,shift_date,status,shift_start,shift_end)
 select %s,%s,'published',t,t+interval '8 hours' from
 (select (%s::date+time '22:00') at time zone 'America/New_York' t) q returning id""",
        user,
        yesterday,
        yesterday,
    )
    r = clock("scheduled", sid=sid, date=yesterday)
    finish(r, 90)
    rejected(lambda: clock("additional", r["id"]), "latest completed")
    assert clock("additional", r["id"], date=yesterday)["work_date"] == str(yesterday)


@check
def invalid_requests_and_permissions():
    assert not one(
        "select has_function_privilege('anon','workforce_clock_in(uuid,date,text,uuid)','EXECUTE')"
    )
    assert not one(
        "select has_column_privilege('authenticated','attendance','work_intent','UPDATE')"
    )
    assert not one(
        "select has_table_privilege('authenticated','payroll_v2_session_readiness','SELECT')"
    )
    marker, ref = leave()
    rejected(lambda: clock("additional", marker), "completed")
    rejected(lambda: clock("work_on_vl", ref), "paid VL")
    rejected(
        lambda: clock("work_on_vl", marker, date=today - timedelta(days=3)), "refresh"
    )
    rejected(
        lambda: clock("work_on_vl", marker, date=today - timedelta(days=1)),
        "first session",
    )
    rejected(lambda: clock("rest_day", marker), "valid work session")
    rejected(lambda: clock("forged", marker), "valid work session")
    rejected(lambda: clock("scheduled", sid=marker), "selection")
    login(admin)
    rejected(lambda: clock("work_on_vl", marker), "access required")


@check
def stale_leave():
    marker, ref = leave()
    login(admin)
    c.execute("update leave_requests set status='cancelled' where id=%s", (ref,))
    login(user)
    rejected(lambda: clock("work_on_vl", marker), "paid VL")


@check
def yesterday_without_overnight():
    yesterday = today - timedelta(days=1)
    sid = shift(date=yesterday)
    origin = one(
        """insert into attendance(user_id,schedule_id,work_date,clock_in,clock_out,attendance_status)
 select %s,%s,%s,t,t+interval '6 hours','present' from (select (%s::date+time '08:00') at time zone 'America/New_York' t) s returning id""",
        user,
        sid,
        yesterday,
        yesterday,
    )
    rejected(lambda: clock("additional", origin, date=yesterday), "overnight")


@check
def genuine_blocker():
    marker, ref = leave()
    r = clock("work_on_vl", marker)
    finish(r, 600)
    # A later void of the approved leave must close the eligibility exception.
    login(admin)
    c.execute("update leave_requests set status='cancelled' where id=%s", (ref,))
    assert calc()["total_payable_minutes"] == 0


@check
def wrong_owner():
    sid = one(
        "insert into work_schedules(user_id,shift_date,status,planned_paid_minutes) values(%s,%s,'published',480) returning id",
        admin,
        today,
    )
    other = one(
        """insert into attendance(user_id,schedule_id,work_date,clock_in,clock_out)
 values(%s,%s,%s,now()-interval '4 hours',now()) returning id""",
        admin,
        sid,
        today,
    )
    rejected(lambda: clock("scheduled", sid=sid), "selection")
    rejected(lambda: clock("additional", other), "latest completed")


@check
def overtime_limit_and_billing():
    marker, _ = leave()
    row = clock("work_on_vl", marker)
    finish(row, 1201, False)
    login(admin)
    rejected(
        lambda: one(
            "select workforce_review_attendance(%s,'approved','fixture')", row["id"]
        ),
        "canonical billed duration",
    )
    assert one(
        "select 'worked_minutes_unclassified'=any(v2_blockers) from payroll_v2_session_readiness"
    )
    assert calc()["total_payable_minutes"] == 0


@check
def holiday_classification():
    sid = one(
        """insert into work_schedules(user_id,shift_date,status,is_holiday,holiday_name,
        shift_start,shift_end) select %s,%s,'published',true,'Fixture holiday',t,t+interval '8 hours'
        from (select date_trunc('minute', now()) t) s returning id""",
        user,
        today,
    )
    row = clock("scheduled", sid=sid)
    finish(row, 60)
    assert one(
        "select holiday_overtime_minutes=60 and rest_day_overtime_minutes=0 from attendance"
    )
    assert calc()["gross_pay"] == 3.2


@check
def commitment_and_classification():
    marker, ref = leave()
    r = clock("work_on_vl", marker)
    finish(r, 600)
    login(admin)
    one(
        "select workforce_admin_save_committed_hours(NULL,%s,%s,480,'test target')",
        user,
        today,
    )
    a = calc()
    assert (
        a["committed_hours"]["covered_minutes"] == 480
        and a["committed_hours"]["remaining_minutes"] == 0
    )
    assert a["gross_pay"] == 57.6 and a["committed_hours"]["monetary_effect"] == 0
    assert one(
        "select rest_day_overtime_minutes=600 and holiday_overtime_minutes=0 from attendance"
    )
    assert one(
        "select 'missing_schedule'=any(payroll_readiness_blockers) from workforce_attendance_payroll_readiness"
    )


@check
def manual_reconciliation():
    marker, ref = leave()
    r = clock("work_on_vl", marker)
    finish(r, 600, False)
    login(admin)
    one(
        """insert into payroll_v2_manual_earnings(payroll_v2_period_id,employee_user_id,description,amount,status,created_by,approved_by,approved_at)
  values(%s,%s,'Manual work reconciliation',32,'approved',%s,%s,now()) returning id""",
        period,
        user,
        admin,
        admin,
    )
    saved = one("select payroll_v2_calculate_employee(%s,%s)", period, user)
    one("select workforce_review_attendance(%s,'approved','fixture')", r["id"])
    a = calc()

    assert saved["gross_pay"] == 57.6 and not a["ready_to_preview"]
    assert any("Reconcile" in b for b in a["blockers"])
    assert one("select amount=32 and status='approved' from payroll_v2_manual_earnings")
    assert one(
        "select (calculation_snapshot->>'gross_pay')::numeric=57.60 from payroll_v2_records"
    )


# Separate database connections and simultaneous transactions, using a real lock.
period = seed()
marker, ref = leave()
barrier = threading.Barrier(2, timeout=10)


def attempt(_):
    with connect() as con:
        with con.transaction():
            con.execute("select set_config('request.jwt.claim.sub',%s,true)", (user,))
            con.execute("set local role authenticated")
            barrier.wait()
            try:
                with con.transaction():
                    con.execute(
                        "select id from workforce_clock_in(null,%s,'work_on_vl',%s)",
                        (today, marker),
                    )
                return "opened"
            except psycopg.Error as e:
                assert "already clocked in" in str(e), e
                return "blocked"


with ThreadPoolExecutor(max_workers=2) as pool:
    assert sorted(pool.map(attempt, range(2))) == ["blocked", "opened"]
assert one("select count(*) from attendance where clock_out is null") == 1
print("PASS concurrent_clock_in")
