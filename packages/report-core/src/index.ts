// Shared report row-shaping used by both the web app and Cloud Functions.
// Data access (client SDK vs Admin SDK) stays in each consumer; everything in
// this module is pure so the two sides cannot drift.

export type ReportRow = Record<string, unknown>;

export interface ReportFilters {
  companyId?: string;
  year?: number;
  month?: number;
  from?: string;
  to?: string;
  employeeIds?: string[];
  [key: string]: unknown;
}

export const IN_QUERY_LIMIT = 30;

export const inChunks = <T>(values: T[], size = IN_QUERY_LIMIT): T[][] => {
  const chunks: T[][] = [];
  for (let i = 0; i < values.length; i += size) {
    chunks.push(values.slice(i, i + size));
  }
  return chunks;
};

export const composeName = (name?: ReportRow): string => {
  if (!name) return "";
  return [name.firstName, name.middleName, name.lastName, name.suffix]
    .filter((part): part is string => typeof part === "string" && part !== "")
    .join(" ");
};

export const matchesDateRange = (
  value: unknown,
  filters: ReportFilters,
): boolean => {
  if (!filters.from && !filters.to) return true;
  if (typeof value !== "string") return true;
  if (filters.from && value < filters.from) return false;
  if (filters.to && value > filters.to) return false;
  return true;
};

export const projectFields = (
  rows: ReportRow[],
  fields?: string[],
): ReportRow[] => {
  if (!fields || fields.length === 0) return rows;
  return rows.map((row) => {
    const projected: ReportRow = {};
    for (const field of fields) projected[field] = row[field];
    return projected;
  });
};

export const filterCompanyPayrolls = (
  payrolls: ReportRow[],
  companyId: string,
  filters: ReportFilters,
): ReportRow[] =>
  payrolls.filter(
    (payroll) =>
      payroll.companyId === companyId &&
      (filters.year === undefined || payroll.year === filters.year) &&
      (filters.month === undefined || payroll.month === filters.month),
  );

export const buildPayrollSummaryRows = (
  payrolls: ReportRow[],
  payrollEmployees: ReportRow[],
): ReportRow[] => {
  const payrollIds = new Set(payrolls.map((p) => String(p.id)));
  const totals = new Map<string, { count: number; gross: number; net: number }>();

  for (const employee of payrollEmployees) {
    const payrollId = String(employee.payrollId);
    if (!payrollIds.has(payrollId)) continue;
    const current = totals.get(payrollId) ?? { count: 0, gross: 0, net: 0 };
    current.count += 1;
    current.gross += Number(employee.grossPay) || 0;
    current.net += Number(employee.netPay) || 0;
    totals.set(payrollId, current);
  }

  return payrolls.map((payroll) => {
    const total = totals.get(String(payroll.id)) ?? {
      count: 0,
      gross: 0,
      net: 0,
    };
    return {
      payrollId: payroll.id,
      name: payroll.name,
      period: `${payroll.month}/${payroll.year}`,
      status: payroll.status,
      employeeCount: total.count,
      totalGrossPay: total.gross,
      totalNetPay: total.net,
    };
  });
};

export const buildEmployeeReportRows = (
  employees: ReportRow[],
  names: ReportRow[],
  companyId: string,
): ReportRow[] => {
  const nameById = new Map(names.map((name) => [String(name.id), name]));
  return employees
    .filter((employee) => employee.companyId === companyId)
    .map((employee) => ({
      employeeId: employee.id,
      name: composeName(nameById.get(String(employee.nameId))),
      isActive: employee.isActive,
      groupId: employee.groupId,
      positionId: employee.positionId,
      areaId: employee.areaId,
      statusId: employee.statusId,
    }));
};

export const mapEarningRows = (rows: ReportRow[]): ReportRow[] =>
  rows.map((row) => ({
    payrollId: row.payrollId,
    nameId: row.nameId,
    earningId: row.earningId,
    amount: row.amount,
  }));

export const mapBenefitRows = (rows: ReportRow[]): ReportRow[] =>
  rows.map((row) => ({
    payrollId: row.payrollId,
    nameId: row.nameId,
    benefitId: row.benefitId,
    employeeShare: row.employeeShare,
    employerShare: row.employerShare,
  }));

export const getCompanyEmployeeIds = (
  employees: ReportRow[],
  companyId: string,
): Set<string> =>
  new Set(
    employees
      .filter((employee) => employee.companyId === companyId)
      .map((employee) => String(employee.id)),
  );

export const buildAttendanceRows = (
  records: ReportRow[],
  companyEmployeeIds: Set<string>,
  filters: ReportFilters,
): ReportRow[] =>
  records
    .filter((record) => companyEmployeeIds.has(String(record.employeeId)))
    .filter((record) => matchesDateRange(record.date, filters))
    .map((record) => ({
      employeeId: record.employeeId,
      date: record.date,
      hoursWorked: record.hoursWorked,
      overtimeHours: record.overtimeHours,
      lateHours: record.lateHours,
      absenceType: record.absenceType,
      absenceReason: record.absenceReason,
    }));
