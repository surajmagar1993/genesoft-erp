# Phase 5 plan: HR lifecycle (from ZOHO_COMPARISON.md)

> **Written:** 2026-12-02 | **Status:** Steps 0–4 done 2026-12-02 (migrations 19–22), Step 5 next | Comparison: `ZOHO_COMPARISON.md` Part 3 (Phase 5) | Phases 1–4: `PHASE1_PLAN.md` … `PHASE4_PLAN.md` (done)

## Owner decisions (2026-12-02)
- **The salary figure is the monthly gross** (asked in Step 3: the form said "Monthly basic salary" while payroll already split it into basic 50%, HRA… as gross). Payroll unchanged; renamed "Monthly gross salary" on the form, the employee dialog, revisions and letters (`{monthlySalary}`; `{basicSalary}` kept as an alias for templates saved earlier).
- **Letters:** each business edits its own letter templates with fill-in fields (`{name}`, `{joiningDate}`, `{salary}`…) on its letterhead; a letter opens as a print-friendly page the browser saves as PDF (like the Phase 4 reports). Every issued letter is saved to the employee's file.
- **Salary revisions:** a revision history (effective date, old/new salary, reason, letter). Payroll pays each month at the salary in force for that month, so back-dated and future revisions come out right. Today's salaries become each employee's first entry.
- **Checklists:** each business writes its own onboarding and offboarding task lists (HR Settings), each task owned by HR, the manager or the employee, with due days. Starting onboarding/offboarding copies the list for that person; an exit can't be completed until clearances are done or waived.
- **Employee files:** employees see their own files in My Space and upload their own documents (ID, certificates); Full HR sees and manages everyone's and can mark a file HR-only. Private storage and signed links, like candidate CVs.

## What exists (audit, 2026-12-02)
- `employees`: status ACTIVE / ON_LEAVE / PROBATION / RESIGNED / TERMINATED, `joiningDate`, `exitDate` (Phase 4, required when leaving, `exitDateFor`), `basicSalary` (one current monthly figure; payroll reads it directly in `generatePayrollRun`, `actions/payroll.ts`), `salaryStructureId`.
- Recruitment: candidates move to OFFERED, then `hireCandidate` creates the employee (no offer letter, no onboarding).
- Private files: `uploadPrivateFile` / `signedDownloadUrl` (`src/lib/storage.ts`), `attachmentFileKind` / `cleanFileName` (`src/lib/attachments.ts`), candidate CVs in `site-private/tenant-cvs/`.
- Print pages: `ReportShell` print styles (no app frame, black on white).
- Nothing yet for letters, salary history, checklists, exits or employee files.

## Rules that apply throughout
- HR managers = Full HR (`getTenantManagerId("hr")`); employees act only for themselves (`assertCanActForEmployee`, My Space is module-free).
- Plan: a new HR part `lifecycle` in `PLAN_PARTS`, on every plan by default (like Phase 2's parts), `assertPlanFeature` + `<PlanGate>`.
- Letters never invent text: an empty field stays visibly empty and the letter can't be issued until it's filled; salary appears only in letters that need it, never on the Organization page.
- Money with `roundMoney`; dates are the business's calendar day; tenant-scoped queries; every change in `tenant_audit_logs`; migrations shown to the owner before applying.

## Steps (each its own commit, checked in the browser, pushed with the owner's OK)

### Step 0: Audit and plan part ✅ done 2026-12-02
- Added `lifecycle` ("HR: onboarding, exits, letters & files") to `PLAN_PARTS`, on every plan by default (a saved plan config without the key gets the default). Each step adds its menu entries to `PLAN_ROUTES` and `<PlanGate feature="lifecycle">` on its pages.

### Step 1: Employee files ✅ done 2026-12-02 (migration `19_employee_files` applied)
> Built: `employee_files` (stored flat as `site-private/tenant-hr/<tenantId>/<employeeId>-<uuid>.<ext>`, so a workspace purge removes them; migration 19's comment still says per-employee folders, kept unchanged because it is applied), rules in `src/lib/employee-files.ts`, actions `src/app/actions/hr/employee-files.ts` (Full HR: anyone's files, HR-only switch, deletes; staff: own record only while employed (not Resigned/Terminated), HR-only hidden, deletes only what they uploaded; plan must include HR and `lifecycle`; uploads, deletes and visibility changes in the activity log). New employee page `/hr/employees/[id]` (work details, Edit for HR editors, Files for Full HR); names in the HR list link to it. My Space → My files (Full HR viewing someone else in the portal sees that person's Files). Integration test `employee-files.int.test.ts`. Also fixed: `payables-reports` test used the UTC date as the business's today (failed every evening after 18:30 UTC).
- `employee_files` (employee, name, category: ID proof / certificate / letter / contract / other, `hrOnly`, uploaded by, size, storage path `site-private/tenant-hr/<tenantId>/<employeeId>/`); migration.
- Files tab on the employee page (HR: upload, mark HR-only, delete); My Space → My files (own, not HR-only; upload own). 4 MB, PDF/images/Word; workspace purge removes the folder; export includes the rows.

### Step 2: Letter templates and issued letters ✅ done 2026-12-02 (migration `20_hr_letters` applied)
> Built: `letter_templates` + `employee_letters` (filled text kept as issued; deleting a template keeps its letters). Rules and text format in `src/lib/letters.ts` (headings, bullets, bold, `{field}` tokens filled in one pass, own keys only; six starter templates with no company facts), actions `actions/hr/letters.ts`. HR Settings → Letter templates (`/hr/settings/letters`, editor with live preview and field buttons, "Add starter templates" once per name under a lock). Employee page → Letters: Issue letter (`/hr/employees/[id]/letters/new`: fields pre-filled from saved details and editable, any still empty blocks issuing; `{employeeAddress}` is always typed in, since employees keep only city/state/country; `{basicSalary}` is the monthly basic). Print page `/hr/portal/letters/[id]` on the letterhead (name, address, phone/email, own-storage logo), module-free and checked in the action: Full HR any letter, the employee their own, also after leaving. My Space shows My letters. Files: former employees now read their own files too, but only current staff upload or delete. Tests `letters.test.ts`, `hr-letters.int.test.ts`.
- `letter_templates` (kind: offer, appointment, salary revision, relieving, experience, address proof, other; title, body in the legal-page markdown format with `{field}` tokens) and `employee_letters` (employee, template, kind, filled body as issued, issued by/at); migration. Starter templates the business edits (plain wording, no invented company facts).
- HR Settings → Letter templates; employee page → Letters: pick template → preview with fields filled (missing fields listed, issue blocked) → Issue → print page on the business letterhead (logo, name, address, legal IDs). Issued letters are kept as issued (later template edits don't change them) and appear in the employee's files.

### Step 3: Salary revisions; payroll follows ✅ done 2026-12-02 (migration `21_salary_revisions` applied: 3 first entries from joining)
> Built: `salary_revisions` (one per employee per day) and `src/lib/salary.ts`: `salaryInForce` (payroll pays a whole month at the entry in force on its last day; no split within a month; someone with no history at all is paid their saved salary), `recordSalaryRevision` (locked per employee, fixes the next entry's "from", keeps `employees.basic_salary` = today's), `formSalaryDay` (a salary typed on the form or in payroll starts on the joining day if they haven't joined or have no history, else today), `moveFirstSalary` (joining day moves → first entry moves), `applyDueSalaryRevisions` in the daily job (UTC day: shortcut noted). Actions `actions/hr/salary.ts` (Full HR: history, Revise salary with start day/amount/reason, delete any entry but the first; amounts never in the activity log). Employee page → Salary card (In force / Upcoming, then "Issue a salary revision letter" with `{newSalary}`, `{previousSalary}`, `{effectiveDate}` from the revision saved last). Found and fixed: `createEmployee` read the business's currency on the main client inside its new transaction (timed out). Test `salary-revisions.int.test.ts`.
- `salary_revisions` (employee, effective date, monthly salary, previous, reason, letter id, by); migration that writes each employee's current salary as their first entry (effective = joining date).
- Employee page → Salary: history, "Revise salary" (effective date, new amount, reason, optional revision letter). `employees.basicSalary` stays the salary in force today (kept by the action), payroll reads `salaryForMonth` (revision in force on the month's last day; a mid-month revision follows the month-end rule, written down here when built). Hiring writes the first revision.
- Integration test: back-dated revision paid in the right month, future one not yet, other tenant untouched.

### Step 4: Onboarding ✅ done 2026-12-02 (migration `22_onboarding_checklists` applied)
> Built: `checklist_templates` (items as JSON: task, owner HR/MANAGER/EMPLOYEE, due days), `employee_checklists` + `employee_checklist_items` (copied when started; done or waived with a reason; complete when every task is done or waived, open again if one is un-ticked). Rules `src/lib/checklists.ts` (`canTick`: HR any, the manager their reports' manager tasks, the person their own; starter onboarding/offboarding lists), actions `actions/hr/checklists.ts`. HR Settings → Checklists (editor with order, owner, due days); employee page → Onboarding (start from a list and day, tick, "Not needed" with a reason, delete); HR → Onboarding page (`/hr/onboarding`, menu, plan part `lifecycle`) with progress and overdue counts; My Space → My tasks (own tasks, and manager tasks for their team; waived ones left out). Offer letters to candidates: `employee_letters.applicant_id` (a letter belongs to an employee or a candidate, checked in the database), issued at the Offered stage from the candidate page (`/hr/recruitment/candidates/[id]/letters/new`, also needs Recruitment in the plan), moved to the employee on hire (both lock the candidate row); a declined candidate's letters stay listed for HR. Hiring now opens the employee page. Tests `checklists.test.ts`, `onboarding.int.test.ts`.
- `checklist_templates` + items (kind onboarding/offboarding, task, owner HR / manager / employee, due days from start) and `employee_checklists` + items (copied, done by/at, waived with reason); migration. HR Settings → Checklists.
- Start onboarding from a new employee or from hiring a candidate (offer letter from the Offered stage, appointment letter on hire). Employee page → Onboarding progress; My Space shows the employee's own tasks; HR list of people being onboarded.

### Step 5: Offboarding
- Start an exit: resignation or termination, notice period, last working day (sets `exitDate`/status through `exitDateFor`), offboarding checklist (handover, asset return, clearances by owner), exit interview (questions written by the business, answers HR-only).
- "Complete exit" only when every clearance is done or waived; then relieving and experience letters. HR list of exits in progress.

### Step 6: Letter requests
- My Space → Request a letter (address proof, bonafide, experience; reason); HR sees requests, issues from the template or declines with a reason; the employee downloads the issued letter from My files.

### Step 7: Check everything
- `tsc`, lint, unit + integration tests (letters, salary in force, checklists, exits, file access incl. HR-only and other tenants), axe sweep light/dark at 1366/1024/768/390, Chrome as Fixo, docs.
