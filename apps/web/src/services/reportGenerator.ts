// Report Generator Service
// Builds tabular report data for scheduled reports and exports.

import { collection, getDocs, query, where } from "firebase/firestore";
import {
  buildAttendanceRows,
  buildEmployeeReportRows,
  buildPayrollSummaryRows,
  filterCompanyPayrolls,
  getCompanyEmployeeIds,
  inChunks,
  mapBenefitRows,
  mapEarningRows,
  projectFields,
  type ReportFilters,
  type ReportRow,
} from "@payroll/report-core";
import { db } from "../config/firebase";

export type { ReportFilters, ReportRow };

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

const getDocsFor = async (collectionName: string): Promise<ReportRow[]> => {
  const snap = await getDocs(collection(db, collectionName));
  return snap.docs.map((d) => ({ ...(d.data() as ReportRow), id: d.id }));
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

const getCompanyPayrolls = async (
  companyId: string,
  filters: ReportFilters,
): Promise<ReportRow[]> =>
  filterCompanyPayrolls(await getDocsFor("payroll"), companyId, filters);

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
  return buildPayrollSummaryRows(payrolls, employees);
};

const buildEmployeeReport = async (
  filters: ReportFilters,
): Promise<ReportRow[]> => {
  const companyId = requireCompanyId(filters);
  const [employees, names] = await Promise.all([
    getDocsFor("employees"),
    getDocsFor("names"),
  ]);
  return buildEmployeeReportRows(employees, names, companyId);
};

const buildPayrollChildReport = async (
  filters: ReportFilters,
  collectionName: string,
  mapRows: (rows: ReportRow[]) => ReportRow[],
): Promise<ReportRow[]> => {
  const companyId = requireCompanyId(filters);
  const payrolls = await getCompanyPayrolls(companyId, filters);
  if (payrolls.length === 0) return [];

  const payrollIds = new Set(payrolls.map((p) => String(p.id)));
  const rows = await fetchByIn(
    collectionName,
    "payrollId",
    payrolls.map((p) => String(p.id)),
  );
  return mapRows(
    rows.filter((row) => payrollIds.has(String(row.payrollId))),
  );
};

const buildAttendanceReport = async (
  filters: ReportFilters,
): Promise<ReportRow[]> => {
  const companyId = requireCompanyId(filters);
  const employees = await getDocsFor("employees");
  const companyEmployeeIds = getCompanyEmployeeIds(employees, companyId);
  const requested = filters.employeeIds?.length
    ? filters.employeeIds.filter((id) => companyEmployeeIds.has(id))
    : [...companyEmployeeIds];

  const records = await fetchByIn("dtr", "employeeId", requested);
  return buildAttendanceRows(records, companyEmployeeIds, filters);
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
      rows = await buildPayrollChildReport(
        filters,
        "payroll_earnings",
        mapEarningRows,
      );
      break;
    case "benefits":
      rows = await buildPayrollChildReport(
        filters,
        "payroll_benefits",
        mapBenefitRows,
      );
      break;
    case "attendance":
      rows = await buildAttendanceReport(filters);
      break;
    default:
      throw new Error(`Unsupported report type: ${reportType}`);
  }

  return projectFields(rows, fields);
};
