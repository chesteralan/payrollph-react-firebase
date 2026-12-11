import { getFirestore } from "firebase-admin/firestore";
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

export type { ReportFilters, ReportRow };

const db = () => getFirestore();

const fetchCollection = async (name: string): Promise<ReportRow[]> => {
  const snap = await db().collection(name).get();
  return snap.docs.map((doc) => ({ ...doc.data(), id: doc.id }));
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
): Promise<ReportRow[]> =>
  filterCompanyPayrolls(await fetchCollection("payroll"), companyId, filters);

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
    fetchCollection("employees"),
    fetchCollection("names"),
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
  const employees = await fetchCollection("employees");
  const companyEmployeeIds = getCompanyEmployeeIds(employees, companyId);
  const requested = filters.employeeIds?.length
    ? filters.employeeIds.filter((id) => companyEmployeeIds.has(id))
    : [...companyEmployeeIds];

  const records = await fetchByIn("dtr", "employeeId", requested);
  return buildAttendanceRows(records, companyEmployeeIds, filters);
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
}
