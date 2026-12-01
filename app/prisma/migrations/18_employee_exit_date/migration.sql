-- Last working day for employees who resigned or were terminated (Phase 4 HR reports: staff turnover, past headcount). Nullable: people who left before this have none (shown as 'date not recorded').
-- AlterTable
ALTER TABLE "employees" ADD COLUMN     "exit_date" TIMESTAMP(3);

