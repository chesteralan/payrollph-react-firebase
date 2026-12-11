import { getFirestore } from "firebase-admin/firestore";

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

const IN_QUERY_LIMIT = 30;

const db = () => getFirestore();

const fetchCollection = async (name: string): Promise<ReportRow[]> => {
  const snap = await db().collection(name).get();
  return snap.docs.map((doc) => ({ ...doc.data(), id: doc.id }));
};

const inChunks = <T>(values: T[], size = IN_QUERY_LIMIT): T[][] => {
  const chunks: T[][] = [];
  for (let i = 0; i < values.length; i += size) {
    chunks.push(values.slice(i, i + size));
  }
  return chunks;
};

const fetchByIn = async (
  name: string,
  field: string,
  values: string[],
): Promise<ReportRow[]> => {
  if (values.length === 0) return [];
  const rows: ReportRow[] = [];
  for (const chunk of inChunks(values)) {
    const snap = await db()
      .collection(name)
      .where(field, "in", chunk)
      .get();
    rows.push(...snap.docs.map((doc) => ({ ...doc.data(), id: doc.id })));
  }
  return rows;
};

const requireCompanyId = (filters: ReportFilters): string => {
  if (!filters.companyId) {
    throw new Error(
      "Report generation requires filters.companyId for this report type",
    );
  }
  return filters.companyId;
};

const getCompanyPayrolls = async (
  companyId: string,
  filters: ReportFilters,
): Promise<ReportRow[]> => {
  const payrolls = await fetchCollection("payroll");
  return payrolls.filter(
    (payroll) =>
      payroll.companyId === companyId &&
      (filters.year === undefined || payroll.year === filters.year) &&
      (filters.month === undefined || payroll.month === filters.month),
  );
};

const buildPayrollSummary = async (
  filters: ReportFilters,
): Promise<ReportRow[]> => {
  const companyId = requireCompanyId(filters);
  const payrolls = await getCompanyPayrolls(companyId, filters);
  if (payrolls.length === 0) return [];

  const employees = await fetchByIn(
    "payroll_employees",
    "payrollId",
    payrolls.map((p) => String(p.id)),
  );

  const totals = new Map<string, { count: number; gross: number; net: number }>();
  for (const employee of employees) {
    const key = String(employee.payrollId);
    const current = totals.get(key) ?? { count: 0, gross: 0, net: 0 };
    current.count += 1;
    current.gross += Number(employee.grossPay) || 0;
    current.net += Number(employee.netPay) || 0;
    totals.set(key, current);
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

const composeName = (name?: ReportRow): string => {
  if (!name) return "";
  return [name.firstName, name.middleName, name.lastName, name.suffix]
    .filter((part): part is string => typeof part === "string" && part !== "")
    .join(" ");
};

const buildEmployeeReport = async (
  filters: ReportFilters,
): Promise<ReportRow[]> => {
  const companyId = requireCompanyId(filters);
  const [employees, names] = await Promise.all([
    fetchCollection("employees"),
    fetchCollection("names"),
  ]);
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

const buildPayrollChildReport = async (
  filters: ReportFilters,
  collectionName: string,
  mapRow: (row: ReportRow) => ReportRow,
): Promise<ReportRow[]> => {
  const companyId = requireCompanyId(filters);
  const payrolls = await getCompanyPayrolls(companyId, filters);
  if (payrolls.length === 0) return [];

  const payrollIds = new Set(payrolls.map((p) => String(p.id)));
  const rows = await fetchByIn(
    collectionName,
    "payrollId",
    [...payrollIds],
  );

  return rows
    .filter((row) => payrollIds.has(String(row.payrollId)))
    .map(mapRow);
};

const matchesDateRange = (
  value: unknown,
  filters: ReportFilters,
): boolean => {
  if (!filters.from && !filters.to) return true;
  if (typeof value !== "string") return true;
  if (filters.from && value < filters.from) return false;
  if (filters.to && value > filters.to) return false;
  return true;
};

const buildAttendanceReport = async (
  filters: ReportFilters,
): Promise<ReportRow[]> => {
  const companyId = requireCompanyId(filters);
  const employees = await fetchCollection("employees");
  const companyEmployeeIds = new Set(
    employees
      .filter((employee) => employee.companyId === companyId)
      .map((employee) => String(employee.id)),
  );
  const requested = filters.employeeIds?.length
    ? filters.employeeIds.filter((id) => companyEmployeeIds.has(id))
    : [...companyEmployeeIds];

  const records = await fetchByIn("dtr", "employeeId", requested);
  return records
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
};

const projectFields = (rows: ReportRow[], fields?: string[]): ReportRow[] => {
  if (!fields || fields.length === 0) return rows;
  return rows.map((row) => {
    const projected: ReportRow = {};
    for (const field of fields) projected[field] = row[field];
    return projected;
  });
};

/** Server-side equivalent of apps/web/src/services/reportGenerator.ts. */
export async function generateReportData(
  reportType: string,
  filters: ReportFilters = {},
  fields?: string[],
): Promise<ReportRow[]> {
  let rows: ReportRow[];

  switch (reportType) {
    case "payroll_summary":
      rows = await buildPayrollSummary(filters);
      break;
    case "employee_report":
      rows = await buildEmployeeReport(filters);
      break;
    case "earnings_breakdown":
      rows = await buildPayrollChildReport(filters, "payroll_earnings", (row) => ({
        payrollId: row.payrollId,
        nameId: row.nameId,
        earningId: row.earningId,
        amount: row.amount,
      }));
      break;
    case "benefits":
      rows = await buildPayrollChildReport(filters, "payroll_benefits", (row) => ({
        payrollId: row.payrollId,
        nameId: row.nameId,
        benefitId: row.benefitId,
        employeeShare: row.employeeShare,
        employerShare: row.employerShare,
      }));
      break;
    case "attendance":
      rows = await buildAttendanceReport(filters);
      break;
    default:
      throw new Error(`Unsupported report type: ${reportType}`);
  }

  return projectFields(rows, fields);
}
