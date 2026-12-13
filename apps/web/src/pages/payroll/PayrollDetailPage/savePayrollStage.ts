import {
  addDoc,
  collection,
  doc,
  getDocs,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from "firebase/firestore";
import { db } from "@/config/firebase";
import type { PayrollEmployee } from "@/types";
import type { ProcessingRow } from "../PayrollDetailPage.types";

export interface SavePayrollStageInput {
  payrollId: string;
  rows: ProcessingRow[];
  employees: PayrollEmployee[];
  earningData: Map<string, Map<string, number>>;
  deductionData: Map<string, Map<string, number>>;
  benefitData: Map<
    string,
    Map<string, { employeeShare: number; employerShare: number }>
  >;
  getEmployeeGross: (row: ProcessingRow) => number;
  getEmployeeNet: (row: ProcessingRow) => number;
}

/**
 * Persist the current payroll row/earning/deduction/benefit edits. Existing
 * child records are soft-deleted and re-created from the in-memory maps.
 */
export async function savePayrollStage({
  payrollId,
  rows,
  employees,
  earningData,
  deductionData,
  benefitData,
  getEmployeeGross,
  getEmployeeNet,
}: SavePayrollStageInput): Promise<void> {
  const savePromises: Promise<unknown>[] = [];

  for (const row of rows) {
    const emp = employees.find((e) => e.nameId === row.nameId);
    if (emp) {
      savePromises.push(
        updateDoc(doc(db, "payroll_employees", emp.id), {
          daysWorked: row.daysWorked,
          absences: row.absences,
          lateHours: row.lateHours,
          overtimeHours: row.overtimeHours,
          basicSalary: row.basicSalary,
          ratePerDay: row.ratePerDay,
          salaryAmount: row.salaryAmount,
          grossPay: getEmployeeGross(row),
          netPay: getEmployeeNet(row),
        }),
      );
    }
  }

  const existingEarnings = await getDocs(
    query(
      collection(db, "payroll_employees_earnings"),
      where("payrollId", "==", payrollId),
    ),
  );
  const existingDeductions = await getDocs(
    query(
      collection(db, "payroll_employees_deductions"),
      where("payrollId", "==", payrollId),
    ),
  );
  const existingBenefits = await getDocs(
    query(
      collection(db, "payroll_employees_benefits"),
      where("payrollId", "==", payrollId),
    ),
  );

  const deletePromises: Promise<unknown>[] = [];
  existingEarnings.docs.forEach((d) =>
    deletePromises.push(
      updateDoc(doc(db, "payroll_employees_earnings", d.id), {
        deleted: true,
      }),
    ),
  );
  existingDeductions.docs.forEach((d) =>
    deletePromises.push(
      updateDoc(doc(db, "payroll_employees_deductions", d.id), {
        deleted: true,
      }),
    ),
  );
  existingBenefits.docs.forEach((d) =>
    deletePromises.push(
      updateDoc(doc(db, "payroll_employees_benefits", d.id), {
        deleted: true,
      }),
    ),
  );

  await Promise.all(deletePromises);

  const addPromises: Promise<unknown>[] = [];
  earningData.forEach((empMap, nameId) => {
    empMap.forEach((amount, earningId) => {
      if (amount > 0) {
        addPromises.push(
          addDoc(collection(db, "payroll_employees_earnings"), {
            payrollId,
            nameId,
            earningId,
            amount,
            createdAt: serverTimestamp(),
          }),
        );
      }
    });
  });
  deductionData.forEach((empMap, nameId) => {
    empMap.forEach((amount, deductionId) => {
      if (amount > 0) {
        addPromises.push(
          addDoc(collection(db, "payroll_employees_deductions"), {
            payrollId,
            nameId,
            deductionId,
            amount,
            createdAt: serverTimestamp(),
          }),
        );
      }
    });
  });
  benefitData.forEach((empMap, nameId) => {
    empMap.forEach(({ employeeShare, employerShare }, benefitId) => {
      if (employeeShare > 0 || employerShare > 0) {
        addPromises.push(
          addDoc(collection(db, "payroll_employees_benefits"), {
            payrollId,
            nameId,
            benefitId,
            employeeShare,
            employerShare,
            createdAt: serverTimestamp(),
          }),
        );
      }
    });
  });

  await Promise.all(addPromises);
}
