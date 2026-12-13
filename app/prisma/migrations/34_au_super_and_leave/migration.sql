-- Australia: casual employees, ordinary hours a week (part-time leave pro rata), employer super on payslips,
-- and the day the funds received a pay run's super (payday super)

-- AlterEnum
ALTER TYPE "EmploymentType" ADD VALUE 'CASUAL';

-- AlterTable
ALTER TABLE "employees" ADD COLUMN     "hours_per_week" DECIMAL(4,1);

-- AlterTable
ALTER TABLE "payroll_runs" ADD COLUMN     "super_received_on" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "payslips" ADD COLUMN     "super_amount" DECIMAL(12,2) NOT NULL DEFAULT 0,
ADD COLUMN     "super_rate" DECIMAL(5,2) NOT NULL DEFAULT 0;
