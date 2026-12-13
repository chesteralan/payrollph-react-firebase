import { formatCurrency } from "@/utils/currency";
import type { PayrollValidationError } from "@/types";
import type { ProcessingRow } from "../PayrollDetailPage.types";

interface NamedItem {
  id: string;
  name: string;
}

export interface PayrollValidationInput {
  rows: ProcessingRow[];
  earningData: Map<string, Map<string, number>>;
  deductionData: Map<string, Map<string, number>>;
  benefitData: Map<
    string,
    Map<string, { employeeShare: number; employerShare: number }>
  >;
  earningsList: NamedItem[];
  deductionsList: NamedItem[];
  benefitsList: NamedItem[];
  getEmployeeNet: (row: ProcessingRow) => number;
}

export function validatePayrollRows({
  rows,
  earningData,
  deductionData,
  benefitData,
  earningsList,
  deductionsList,
  benefitsList,
  getEmployeeNet,
}: PayrollValidationInput): PayrollValidationError[] {
  const errors: PayrollValidationError[] = [];

  if (rows.length === 0) {
    errors.push({
      field: "employees",
      message: "No employees in this payroll",
      severity: "error",
    });
    return errors;
  }

  for (const row of rows) {
    if (row.daysWorked === 0 && row.absences === 0) {
      errors.push({
        field: "dtr",
        nameId: row.nameId,
        employeeName: row.lastName,
        message: "No DTR data entered",
        severity: "warning",
      });
    }

    if (row.basicSalary <= 0) {
      errors.push({
        field: "salary",
        nameId: row.nameId,
        employeeName: row.lastName,
        message: "Basic salary is not set",
        severity: "error",
      });
    }

    if (
      row.daysWorked < 0 ||
      row.absences < 0 ||
      row.lateHours < 0 ||
      row.overtimeHours < 0
    ) {
      errors.push({
        field: "dtr",
        nameId: row.nameId,
        employeeName: row.lastName,
        message: "Negative values detected in DTR",
        severity: "error",
      });
    }

    const empEarnings = earningData.get(row.nameId);
    if (empEarnings) {
      empEarnings.forEach((amount, earningId) => {
        if (amount < 0) {
          const earning = earningsList.find((e) => e.id === earningId);
          errors.push({
            field: "earnings",
            nameId: row.nameId,
            employeeName: row.lastName,
            message: `Negative earning: ${earning?.name || "Unknown"}`,
            severity: "error",
          });
        }
      });
    }

    const empDeductions = deductionData.get(row.nameId);
    if (empDeductions) {
      empDeductions.forEach((amount, deductionId) => {
        if (amount < 0) {
          const deduction = deductionsList.find((d) => d.id === deductionId);
          errors.push({
            field: "deductions",
            nameId: row.nameId,
            employeeName: row.lastName,
            message: `Negative deduction: ${deduction?.name || "Unknown"}`,
            severity: "error",
          });
        }
      });
    }

    const empBenefits = benefitData.get(row.nameId);
    if (empBenefits) {
      empBenefits.forEach(({ employeeShare, employerShare }, benefitId) => {
        if (employeeShare < 0 || employerShare < 0) {
          const benefit = benefitsList.find((b) => b.id === benefitId);
          errors.push({
            field: "benefits",
            nameId: row.nameId,
            employeeName: row.lastName,
            message: `Negative benefit: ${benefit?.name || "Unknown"}`,
            severity: "error",
          });
        }
      });
    }

    const netPay = getEmployeeNet(row);
    if (netPay < 0) {
      errors.push({
        field: "summary",
        nameId: row.nameId,
        employeeName: row.lastName,
        message: `Negative net pay: ${formatCurrency(netPay)}`,
        severity: "error",
      });
    }
  }

  const errorCount = errors.filter((e) => e.severity === "error").length;
  if (errorCount > 0) {
    errors.unshift({
      field: "general",
      message: `${errorCount} error(s) must be resolved before publishing`,
      severity: "error",
    });
  }

  return errors;
}
