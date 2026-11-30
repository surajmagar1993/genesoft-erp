# Phase 2 plan: HR foundation (from ZOHO_COMPARISON.md)

> **Written:** 2026-11-30 | **Status:** started 2026-11-30 | Comparison: `ZOHO_COMPARISON.md` Part 2 | Phase 1: `PHASE1_PLAN.md` (done)

## Owner decisions
- **Leave types (2026-11-29):** each business defines its own leave types, replacing the fixed six (`LeaveType` enum). Needs a migration; today's leave records are kept and mapped.
- **Approvals (2026-11-29):** stay by role (manager / admin). Approval chains come later.
- **Plans (2026-11-30):** the new HR pieces can be added to or removed from any plan later. Each piece gets its own switch in Admin → Pricing → Limits & modules (like Rentals), on every plan to begin with.
- **Parked HR modules (2026-11-30):** Performance & training and Recruitment are **rebuilt** in Phase 2 (they stay switched off until their rebuild is done).

## Goal
HR that a small business can run payroll on: its own leave types with balances, holidays and a work week, attendance that adds up to payable days, shifts, loss of pay flowing into payroll, an employee home (My Space), and Performance and Recruitment rebuilt to the same standard as the Books screens.

## Rules that apply throughout
- Same as Phase 1: tenant checks on every id, `assertTenantRefs` / `assertCanActForEmployee`, writers `getTenantWriterId("hr")`, approvals and settings `getTenantManagerId("hr")`; employees act only for themselves through `hr/portal`.
- **Every migration is shown to the owner before it is applied to the shared database** (`prisma migrate deploy`), with existing data kept and mapped. Integration tests cover each migration's data mapping.
- Dates are calendar days (UTC midnight), never shifted by the viewer's time zone.
- No invented data: no sample holidays, shifts or leave types in real workspaces. A new business gets a suggested starter set it confirms (by its country), never silent seeding.
- Lists use the Phase 1 list + detail screen where it fits (`DocumentWorkspace`), saved views in the URL, paging.

## Steps (each one is its own commit, checked in the browser, pushed with the owner's OK)

### Step 0: Plan switches and audit
- Plan feature switches for: leave policies & holidays, shifts, performance & training, recruitment (`plan-config-shared.ts`, `assertPlanFeature` / `<PlanGate>`), on every plan by default.
- Read the current HR, portal, payroll, performance and recruitment code and list what is kept, fixed or replaced (notes in this file).

**Done 2026-11-30.** Plan parts `leave`, `shifts`, `performance`, `recruitment` (`PLAN_PARTS` in `plan-config-shared.ts`, on every plan; performance/recruitment hidden in Admin → Pricing while parked via `PARKED_MODULE_KEYS`; their pages behind `<PlanGate>`; menu follows `PLAN_ROUTES`). Server-side `assertPlanFeature` comes with each part's own step.

**Audit (what exists today):**
- `actions/hr.ts`: overview, employees, departments, designations, `recordAttendance` (managers), leave request + approve/reject. `actions/hr/portal.ts`: employee clock in/out, own leave, own tasks. Kept; leave and attendance parts are reworked in Steps 1–4.
- **Leave days** are counted as calendar days between start and end, in two copies (`hr.ts` `_submitLeaveRequest`, `portal.ts` `applyEmployeeLeave`): weekends and holidays count as leave. Fixed in Step 3 with one shared counter in `src/lib`.
- **Attendance dates** use the server's local day (`startOfDay(new Date())`, `new Date(y, m, d)`): on Vercel that is UTC, so an employee in India clocking in before 05:30 IST lands on the previous day. Fixed in Step 4 (the business's time zone decides the day).
- **Payroll** (`actions/payroll.ts`): LOP = approved `UNPAID` leave + `ABSENT`/`HALF_DAY` attendance not covered by leave + days before joining; daily rate = monthly CTC ÷ calendar days; weekends, holidays and leave balances aren't considered. Replaced in Step 6 (payable days from the calendar); keep PF/ESI/PT/TDS as they are.
- **Performance** (`actions/hr/performance.ts`, 811 lines, client 1,871) and **Recruitment** (`actions/recruitment.ts`, 627 lines, client 1,901): one big tabbed client each, modals for every form (against the "forms are full pages" rule). Audited in detail at Steps 8–9.

### Step 1: Leave types and policies (migration 1) ✅ done 2026-11-30 (migration `7_leave_types` applied to the shared DB with the owner's OK)
- New `leave_types` table per business: name, code, colour, paid or unpaid, yearly entitlement, how it builds up (all at the start of the year / monthly), carry forward (none / up to N days), half days allowed, needs a document after N days, active.
- `leaves.leave_type_id` replaces the enum: the migration creates each business's types from the six it already uses and points every existing leave at its type. The old column stays read-only until a later clean-up.
- Settings → HR → Leave types: list + edit page; suggested starter set by country.

**Done:** `leave_types` (model `LeavePolicy`) and `leaves.leave_type_id`; HR Settings (`/hr/settings`, menu "HR Settings") → Leave types list + full-page form; "Add suggested types" (names only, allowances 0). One `createLeaveRequest` (`src/lib/leave-types.ts`) for the HR screen and the portal (the portal had no overlap check). Requests write `leaves.type` from `legacyTypeFor` (paid/unpaid first) so payroll's loss of pay still works; switching a type paid ↔ unpaid rewrites its open requests. Portal balances come from the business's types (the old 12/12/18 days were made up); allowances only with the plan's leave policies; monthly types build up a twelfth a month; requests can't exceed what's left. Leave days stay calendar days (as payroll) until Step 3. Workflow `LEAVE_REQUESTED` keeps `leaveType` = old code, adds `leaveTypeName`. "Ask for a document" is stored but not shown until attachments exist (Phase 3). Performance/recruitment write actions call `assertPlanFeature`.

### Step 2: Balances and the leave year ✅ done 2026-11-30 (migration `8_leave_adjustments` applied with the owner's OK)
- Balance per employee, type and leave year = built up − taken (approved) − booked (pending) + adjustments. A `leave_adjustments` table (migration 2) holds opening balances, manual grants and comp-off credits, each with who and why (logged).
- Leave year: calendar year by default, or the business's financial year (setting).
- Applying for leave shows the balance and refuses going below zero for paid types (managers can still approve unpaid).

**Done:** pure balance engine in `src/lib/leave-days.ts` (`leaveYearOf`, `allowanceFor`: yearly at once / monthly a twelfth per month started, pro-rated from the joining month; `leaveBalance`: carry forward walked year to year from the leave year the type was set up in, pending days count against the carry); `leaveBalancesFor` (`src/lib/leave-types.ts`) for many employees at once. HR → Leave balances (`/hr/leave-balances`, menu "Leave Balances", ?year=) and each employee's page with carried / given / adjusted / taken / waiting / left and Adjust balance (opening balance, granted, correction; managers; logged; removable). HR Settings → Leave year: calendar or the business's financial year (`settings.hr.leaveYear`); refused once adjustments exist and the financial year doesn't start in January. Known limit: changing the financial year start in the company profile after adjustments moves them (rare; Step 10 re-checks).

### Step 3: Holidays, work week, comp-off ✅ done 2026-11-30 (migration `9_holidays_comp_off` applied with the owner's OK)
- `holidays` table (migration 3): date, name, optional/restricted. Settings → HR → Holidays, one list per year, CSV import.
- Work week (which days are weekends) in HR settings.
- Leave days count only working days (weekends and holidays skipped); half days.
- Comp-off: an employee who worked on a weekend or holiday asks for a credit; a manager approves it into `leave_adjustments`.

**Done:** `holidays` and `comp_off_requests` tables. HR Settings → Work week and comp-off (`settings.hr.weekend`, none chosen = every day counts, never assumed; `settings.hr.compOffLeaveTypeId`, a paid active type) and → Holidays (per year, optional ones are working days, CSV import). `workCalendar()` (`src/lib/leave-types.ts`, empty without the plan's leave part) feeds `countLeaveDays`; the portal's day count uses the same calendar. Payroll splits a leave across months by working days (UTC month bounds), falling back to calendar days when every day of a saved leave later became a weekend or holiday. Comp-off: employees ask in the Employee Portal (weekend/holiday worked, within 90 days, half days, cancel while waiting; a rejected day can be asked again), managers decide on HR → Comp-off (menu "Comp-off"); approval adds a COMP_OFF adjustment in one transaction; own requests need another manager.

### Step 4: Attendance that adds up ✅ done 2026-11-30 (migration `10_attendance_breaks_corrections` applied with the owner's OK)
- Week view per employee (one row per day: weekend, holiday, leave, present with hours, absent) and a summary bar: payable days, present, paid leave, unpaid leave, holidays, weekends.
- Correction requests (missed check-in/out) approved by a manager; breaks.
- Team view for managers (who is in, on leave, absent today).

**Done:** `attendances.break_minutes` / `break_started_at` and `attendance_corrections`. Pure day-by-day logic in `src/lib/attendance-days.ts` (`attendancePeriod`: kind per day, summary with payable days = days − unpaid leave − absences, as payroll deducts); server side `src/lib/attendance.ts` (`businessToday` in the business's time zone, `employeeAttendance`, `workedHours`). Clock in/out and breaks use the business's calendar day; clocking out without a clock-in refuses (it used to invent a check-in 8 hours earlier) and a manager's "Present" without times no longer records made-up 8/4 hours. HR → Attendance (menu "Attendance"): today's board (in, on a break, clocked out, on leave, absent, not in yet) and corrections waiting (approve writes the times into the day, breaks kept; own corrections need someone else); each person's week. Employee Portal: My week (summary bar, previous/next, Fix → correction request), Start/End break. Review fixes: a shift past midnight clocks out onto the day it started; manager edits keep clocked times they don't change and take breaks off the hours; the HR overview's day is the business's; corrections keep or close a running break; clock-out, breaks and corrections are safe against double clicks. Known shortcut: under 5 hours = half day until Step 5 shifts.

### Step 5: Shifts (migration 4) ✅ done 2026-11-30 (migrations `11_shifts` and `12_attendance_shift_index` applied with the owner's OK)
- Shifts: name, start, end, grace minutes, break, working days. Assigned per employee from a date (history kept).
- Late check-in / early check-out marks from the shift; attendance hours follow it.

**Done:** `shifts` (times in the business's zone, overnight allowed, grace, planned break, optional half-day mark, one default, on/off) and `shift_assignments` (from a date, history kept); `attendances.shift_id/late_minutes/early_minutes`. Pure rules in `src/lib/shift-rules.ts` (`shiftWindow`, `shiftDayFor`, `shiftMarks`); `shiftFor()` (`src/lib/shifts.ts`: latest assignment, a switched-off shift falls back to the default; plan part `shifts`). Clock-in marks late (a night-shift check-in after midnight counts for the night before), clock-out marks early and half day, corrections and manager edits store the marks (manager's status kept). The made-up 5-hour half-day rule is gone: without a shift, no half day is assumed. HR Settings → Shifts (list, full-page form, put people on a shift from a date); week views show the shift and late/early minutes. Payroll counts LATE days as present. Also: the demo employee "Aarav Sharma" (@genesoft.internal) was removed from Fixo at the owner's request.

### Step 6: Loss of pay into payroll ✅ done 2026-11-30 (no migration)
- Payable days per pay period from Steps 2–5: unpaid leave, leave beyond balance and unexplained absences become loss-of-pay days; holidays and weekends don't.
- Payroll run shows the days used per employee and the LOP deduction; integration test from leave → attendance → payslip.

**Done:** payroll (`actions/payroll.ts`) takes paid/unpaid as the leave was approved (the marker set from the leave type when requested; a type change moves only requests still waiting, so approved leave isn't re-priced later), splits leave across months by working days (Step 3), counts marked absences not covered by leave and the days before joining as loss of pay; days nobody recorded aren't docked (a business not tracking attendance isn't penalised). Month bounds, joining dates and day matching are UTC calendar days like the stored dates (they used the server's local time). The pay run shows paid leave days and "N loss of pay · −amount" per person. Review fixes: the pay run shows amounts in the business's currency (was always ₹); the month's last day is included whatever time a row carries; absences before joining or on weekends/holidays aren't docked; loss of pay is capped at the month's days; a joiner without attendance is present from the joining day; joining dates are stored as calendar days; the run's employee count is the people on it. Daily rate stays monthly salary ÷ days in the month. Not done: leave beyond balance needs no payroll rule because requests can't exceed the balance (Step 2).

### Step 7: My Space and Organization ✅ done 2026-11-30 (no migration)
- **My Space** (every employee, `hr/portal`): check-in widget, my leave balances and requests, my attendance week, upcoming holidays, my payslips; managers also see their approvals.
- **Organization:** directory, department tree, birthdays, new joiners, holiday calendar.

**Done:** My Space = the Employee Portal (check-in and breaks, My week, balances, leave and comp-off, payslips, tasks) plus Upcoming holidays and, for managers (Full HR access, as deciding needs), "Waiting for you" (leave requests, comp-off, attendance corrections with links). Organization (`/hr/organization`, menu "Organization", module-free like the portal: `moduleForPath`): searchable directory, departments with their people, birthdays in the next 30 days (day and month only), joiners in the last 30 days, this year's holidays. Work details only (no salary, phone, address or full date of birth); people who have left aren't listed. Owner decision (2026-11-30): every member sees the directory, but only when the plan includes HR (`<PlanGate feature="hr">`, `PLAN_ROUTES`). Review fixes: joiners only once they've started; "Waiting for you" only for those who can decide (manager with Full HR, as the decision actions); birthdays by day in the business's zone.

### Step 8: Performance & training rebuilt ✅ done 2026-11-30 (no migration; switched back on)
- Audit the parked module first (models `AppraisalCycle`, `PerformanceReview`, `EmployeeGoal`, `TrainingProgram`, `TrainingEnrollment`).
- Review cycles with KRAs/goals and weights, self review then manager review, final rating, history per employee; goals with progress; training programmes with enrolment and completion. Screens on the shared list + detail pattern.

**Audit (2026-11-30):** the data model (cycles, reviews, goals, programmes, enrolments) was kept. The actions had gaps: a review's employee, cycle and reviewer weren't checked against the business; any HR editor could write anyone's self-review; ratings weren't range-checked; a completed review could be overwritten; every review was pre-filled with competency scores of 3 (made up). The screen was one 1,871-line tabbed page with pop-up forms.
**Done:** `actions/hr/performance.ts` rewritten (all `safeAction`, plan part `performance`, tenant-checked ids, audit log). Pure rules in `src/lib/performance-rules.ts` (ratings 1–5 in half steps, cycles move forward one step, goal weights ≤ 100, weighted progress). HR → Performance: cycles list, full-page cycle form, cycle page (move to the next step, completing needs every review done; add people: one review each, their reporting manager as reviewer, nothing pre-filled), review page (goals with weights and progress, add goal, the self-review read-only, the reviewer's evaluation: ratings, feedback, strengths, to work on, promotion; managers can't review themselves, admins can). Training: programmes list, full-page form, programme page (enrol up to the seats, status and score 0–100 per person). Employee Portal → My reviews and goals (`/hr/portal/performance`): goal progress and the self-review, written only by the employee. Performance & training is off the parked list (`features.ts`); Recruitment stays parked until Step 9. Review fixes: goals are edited within their own cycle; adding people and enrolling run under a lock (no duplicate reviews, no overbooked seats); a dropped person takes a seat back only if one is free; a completion date stays when the score is corrected; cancelled goals are frozen and left out of progress; managers linked to their employee record by email can't review themselves; reviews are completed only while the cycle runs; completed cycles can't be edited; goals are set by managers.

### Step 9: Recruitment rebuilt ✅ done 2026-11-30 (no migration; switched back on)
- Audit the parked module first (`JobOpening`, `JobApplicant`, `ApplicantInterview`).
- Job openings, candidate pipeline (stages), interviews with feedback, offer, and "Make employee" that creates the employee record. Candidate CVs through `storage.ts` (private bucket).

**Audit (2026-11-30):** the data model was kept (its database defaults "On-site", 30-day notice and INR are now never relied on: the app sets them or leaves them empty). The actions didn't check a candidate's job or an interviewer against the business, let stages jump anywhere (even to Hired without an employee), let a rejected candidate be hired, read interview times in the server's zone, took the CV as a typed link, and had no way to delete a candidate. One 1,901-line tabbed page; the HR page carried a parked Recruitment tab.
**Done:** `actions/recruitment.ts` rewritten (all `safeAction`, plan part `recruitment`, tenant-checked ids, audit log). Pipeline rules in `src/lib/recruitment-rules.ts` (forward moves, reject with a reason from any open stage, reconsider a rejection, Hired only through Make employee). HR → Recruitment (menu "Recruitment"): job openings list and full-page form (salary in the business currency), job page with candidates grouped by stage, add candidate with a CV (PDF/Word checked by its bytes, ≤ 4 MB, private bucket `site-private` under `tenant-cvs/<tenant>/`, stored as `private:<path>`, downloaded through a 2-minute signed link), candidate page (move along with a rating, schedule interviews in the business's time, record outcome with rating/feedback/recommendation, Make employee from Offered in one transaction (job closes when filled), delete a candidate with their CV). The HR page's old Recruitment tab is gone; Recruitment is off the parked list. Also fixed: server actions accepted only 1 MB, so CV uploads (website careers too) over 1 MB failed; now `bodySizeLimit` 4.5 MB and CVs ≤ 4 MB (Vercel's request limit is 4.5 MB). Review fixes: every field is checked before a CV is stored and the file is removed if saving fails; a rejection can be reconsidered on screen; hiring fires EMPLOYEE_JOINED and uses the HR employee-number series; interviewers must be current staff; ids are checked; reads and CV links need the plan's recruitment part; the HR page's Performance/Recruitment buttons follow the plan; deleting a workspace for good also removes its candidate CVs and logo from storage.

### Step 10: Check everything
- `tsc`, lint, unit and integration tests (migrations' data mapping, balances, LOP into payroll).
- Axe sweep of every changed page, light and dark, at 1366 / 1024 / 768 / 390.
- Full-screen Chrome check as Fixo (read-only on real data) and as an employee.
- Docs: CLAUDE.md, REMAINING_TASKS, TASK_TRACKER, memory, graphify; parked switches updated in `features.ts` and the website/legal pages only once modules are back on.

## Not in Phase 2
- Approval chains, custom fields (Phase 6). Onboarding/offboarding, HR letters, salary revisions (Phase 5). HR reports (Phase 4). Timesheets billed to clients, benefits, help desk, surveys, LMS, OKR (later).
