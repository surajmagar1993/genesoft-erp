-- Index for attendances.shift_id (the shift foreign key), so deleting or looking up a shift doesn't scan all attendance.

-- CreateIndex
CREATE INDEX "attendances_shift_id_idx" ON "attendances"("shift_id");

