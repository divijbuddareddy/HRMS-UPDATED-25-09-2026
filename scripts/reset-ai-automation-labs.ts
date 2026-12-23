import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

/**
 * Resets leave history, leave policies (CL = 1/mo, SL = 0.5/mo), and attendance records
 * ONLY for the AI Automation Labs tenant, preserving all employees and public holidays.
 *
 * Usage:
 *   npx tsx scripts/reset-ai-automation-labs.ts --dry-run
 *   npx tsx scripts/reset-ai-automation-labs.ts --apply
 */
async function main() {
  const args = new Set(process.argv.slice(2));
  const apply = args.has('--apply');
  const dryRun = !apply;

  const tenants = await prisma.tenant.findMany({
    select: { id: true, name: true, slug: true, settings: true },
  });

  const target = tenants.find(
    (t) =>
      t.slug.toLowerCase() === 'ai-automation-labs' ||
      t.name.toLowerCase().includes('ai automation labs')
  );

  if (!target) {
    console.error('Could not find AI Automation Labs tenant. Found tenants:', tenants.map((t) => `${t.name} (${t.slug})`));
    process.exit(1);
  }

  if (target.name.toLowerCase().includes('manasum') || target.slug.toLowerCase().includes('manasum')) {
    console.error('Safety abort: matched tenant looks like Manasum:', target);
    process.exit(1);
  }

  const [empCount, holidayCount, leaveReqCount, leaveLedgerCount, rawPunchCount, dailyAttCount, regCount, leaveTypes] =
    await Promise.all([
      prisma.employee.count({ where: { tenantId: target.id } }),
      prisma.holiday.count({ where: { tenantId: target.id } }),
      prisma.leaveRequest.count({ where: { tenantId: target.id } }),
      prisma.leaveLedger.count({ where: { tenantId: target.id } }),
      prisma.rawAttendancePunch.count({ where: { tenantId: target.id } }),
      prisma.dailyAttendanceRecord.count({ where: { tenantId: target.id } }),
      prisma.attendanceRegularization.count({ where: { tenantId: target.id } }),
      prisma.leaveType.findMany({
        where: { tenantId: target.id },
        include: { policy: true },
      }),
    ]);

  console.log('Target Tenant:', { id: target.id, name: target.name, slug: target.slug });
  console.log('Preserved:', { employees: empCount, holidays: holidayCount });
  console.log('To Reset:', {
    leaveRequests: leaveReqCount,
    leaveLedger: leaveLedgerCount,
    rawAttendancePunches: rawPunchCount,
    dailyAttendanceRecords: dailyAttCount,
    attendanceRegularizations: regCount,
  });
  console.log(
    'Current Leave Types:',
    leaveTypes.map((lt) => ({
      code: lt.code,
      name: lt.name,
      accrualRate: lt.policy?.accrualRate,
      annualQuota: lt.policy?.annualQuota,
    }))
  );

  if (dryRun) {
    console.log('\n[DRY RUN] No changes applied. Pass --apply to execute.');
    return;
  }

  let settingsObj: Record<string, unknown> = {};
  try {
    settingsObj = target.settings ? JSON.parse(target.settings) : {};
  } catch {
    settingsObj = {};
  }
  settingsObj.leaveAccrualStartDate = '2026-12-01';
  settingsObj.attendanceStartDate = '2026-12-22';

  await prisma.$transaction(async (tx) => {
    await tx.attendanceRegularization.deleteMany({ where: { tenantId: target.id } });
    await tx.dailyAttendanceRecord.deleteMany({ where: { tenantId: target.id } });
    await tx.rawAttendancePunch.deleteMany({ where: { tenantId: target.id } });

    await tx.leaveRequest.deleteMany({ where: { tenantId: target.id } });
    await tx.leaveLedger.deleteMany({ where: { tenantId: target.id } });

    for (const lt of leaveTypes) {
      const code = lt.code.toUpperCase();
      if (code === 'CL') {
        await tx.leavePolicy.upsert({
          where: { leaveTypeId: lt.id },
          update: {
            accrualFrequency: 'MONTHLY',
            accrualRate: 1,
            annualQuota: 12,
          },
          create: {
            tenantId: target.id,
            leaveTypeId: lt.id,
            accrualFrequency: 'MONTHLY',
            accrualRate: 1,
            annualQuota: 12,
          },
        });
      } else if (code === 'SL') {
        await tx.leavePolicy.upsert({
          where: { leaveTypeId: lt.id },
          update: {
            accrualFrequency: 'MONTHLY',
            accrualRate: 0.5,
            annualQuota: 6,
            allowHalfDay: true,
          },
          create: {
            tenantId: target.id,
            leaveTypeId: lt.id,
            accrualFrequency: 'MONTHLY',
            accrualRate: 0.5,
            annualQuota: 6,
            allowHalfDay: true,
          },
        });
      }
    }

    await tx.tenant.update({
      where: { id: target.id },
      data: { settings: JSON.stringify(settingsObj) },
    });
  });

  console.log('\n[APPLIED] AI Automation Labs leave & attendance reset complete.');
}

main()
  .catch((err) => {
    console.error('Reset failed:', err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
