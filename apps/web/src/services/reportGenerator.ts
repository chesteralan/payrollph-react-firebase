// Report Generator Service
// Builds tabular report data for scheduled reports and exports.

import { collection, getDocs, query, where } from "firebase/firestore";
import { db } from "../config/firebase";
import type { Employee, Payroll, PayrollEmployee } from "../types";

/**
 * Report types supported by the scheduler (see `ScheduledReport.reportType`).
 * `custom` is intentionally rejected: it has no server-side definition yet.
 */
export type ReportType =
  | "payroll_summary"
  | "employee_report"
  | "earnings_breakdown"
  | "attendance"
  | "benefits"
  | "custom";

export interface ReportFilters {
  companyId?: string;
  year?: number;
  month?: number;
  from?: string;
  to?: string;
  employeeIds?: string[];
  [key: string]: unknown;
}

export type ReportRow = Record<string, unknown>;

const IN_QUERY_LIMIT = 30;

const getDocsFor = async (collectionName: string): Promise<ReportRow[]> => {
  const snap = await getDocs(collection(db, collectionName));
  return snap.docs.map((d) => ({ ...(d.data() as ReportRow), id: d.id }));
};

const inChunks = <T>(values: T[], size = IN_QUERY_LIMIT): T[][] => {
  const chunks: T[][] = [];
  for (let i = 0; i < values.length; i += size) {
    chunks.push(values.slice(i, i + size));
  }
  return chunks;
};

const fetchByIn = async (
  collectionName: string,
  field: string,
  values: string[],
): Promise<ReportRow[]> => {
  if (values.length === 0) return [];
  const results: ReportRow[] = [];
  for (const chunk of inChunks(values)) {
    const snap = await getDocs(
      query(collection(db, collectionName), where(field, "in", chunk)),
    );
    results.push(
      ...snap.docs.map((d) => ({ ...(d.data() as ReportRow), id: d.id })),
    );
  }
  return results;
};

const requireCompanyId = (filters: ReportFilters): string => {
  if (!filters.companyId) {
    throw new Error(
      "generateReportData requires filters.companyId for this report type",
    );
  }
  return filters.companyId;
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

const composeName = (name?: ReportRow): string => {
  if (!name) return "";
  return [name.firstName, name.middleName, name.lastName, name.suffix]
    .filter((part): part is string => typeof part === "string" && part !== "")
    .join(" ");
};

const getCompanyPayrolls = async (
  companyId: string,
  filters: ReportFilters,
): Promise<Payroll[]> => {
  const payrolls = (await getDocsFor("payroll")) as unknown as Payroll[];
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

  const employees = (await fetchByIn(
    "payroll_employees",
    "payrollId",
    payrolls.map((p) => p.id),
  )) as unknown as PayrollEmployee[];

  const totals = new Map<
    string,
    { count: number; gross: number; net: number }
  >();
  for (const employee of employees) {
    const current = totals.get(employee.payrollId) ?? {
      count: 0,
      gross: 0,
      net: 0,
    };
    current.count += 1;
    current.gross += Number(employee.grossPay) || 0;
    current.net += Number(employee.netPay) || 0;
    totals.set(employee.payrollId, current);
  }

  return payrolls.map((payroll) => {
    const total = totals.get(payroll.id) ?? { count: 0, gross: 0, net: 0 };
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

const buildEmployeeReport = async (
  filters: ReportFilters,
): Promise<ReportRow[]> => {
  const companyId = requireCompanyId(filters);
  const [employees, names] = await Promise.all([
    getDocsFor("employees"),
    getDocsFor("names"),
  ]);
  const nameById = new Map(names.map((name) => [name.id, name]));

  return (employees as unknown as Employee[])
    .filter((employee) => employee.companyId === companyId)
    .map((employee) => ({
      employeeId: employee.id,
      name: composeName(nameById.get(employee.nameId)),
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

  const payrollIds = new Set(payrolls.map((p) => p.id));
  const rows = await fetchByIn(
    collectionName,
    "payrollId",
    payrolls.map((p) => p.id),
  );

  return rows
    .filter((row) => payrollIds.has(String(row.payrollId)))
    .map(mapRow);
};

const buildAttendanceReport = async (
  filters: ReportFilters,
): Promise<ReportRow[]> => {
  const companyId = requireCompanyId(filters);
  const employees = (await getDocsFor("employees")) as unknown as Employee[];
  const companyEmployeeIds = new Set(
    employees
      .filter((employee) => employee.companyId === companyId)
      .map((employee) => employee.id),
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
    for (const field of fields) {
      projected[field] = row[field];
    }
    return projected;
  });
};

/**
 * Generate report data for a scheduled report.
 *
 * Company-scoped reports require `filters.companyId`; passing a missing company
 * id throws rather than returning cross-tenant data. Unsupported types throw so
 * the scheduled run is recorded as failed instead of silently producing an empty
 * file.
 */
export const generateReportData = async (
  reportType: string,
  filters: ReportFilters = {},
  fields?: string[],
): Promise<ReportRow[]> => {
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
};
