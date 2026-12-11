import { useState } from "react";
import { collection, getDocs } from "firebase/firestore";
import { db } from "@/config/firebase";
import { useToast } from "@/hooks/useToast";
import type { VerificationResult } from "./DatabasePage.types";

export function useDatabaseVerification() {
  const { addToast } = useToast();
  const [verificationResults, setVerificationResults] = useState<
    VerificationResult[]
  >([]);
  const [verifying, setVerifying] = useState(false);

  const runVerification = async () => {
    setVerifying(true);
    setVerificationResults([]);
    const results: VerificationResult[] = [];

    try {
      const [
        employeesSnap,
        namesSnap,
        payrollSnap,
        payrollEmpsSnap,
        payrollGroupsSnap,
        salariesSnap,
      ] = await Promise.all([
        getDocs(collection(db, "employees")),
        getDocs(collection(db, "names")),
        getDocs(collection(db, "payroll")),
        getDocs(collection(db, "payroll_employees")),
        getDocs(collection(db, "payroll_groups")),
        getDocs(collection(db, "salaries")),
      ]);

      const employees = employeesSnap.docs.map((d) => ({
        id: d.id,
        ...d.data(),
      })) as Array<{
        id: string;
        nameId?: string;
        employeeCode?: string;
        firstName?: string;
        lastName?: string;
      }>;
      const names = namesSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
      const payroll = payrollSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
      const payrollEmps = payrollEmpsSnap.docs.map((d) => ({
        id: d.id,
        ...d.data(),
      })) as Array<{ id: string; payrollId?: string }>;
      const payrollGroups = payrollGroupsSnap.docs.map((d) => ({
        id: d.id,
        ...d.data(),
      })) as Array<{ id: string; payrollId?: string; groupId?: string }>;
      const salaries = salariesSnap.docs.map((d) => ({
        id: d.id,
        ...d.data(),
      })) as Array<{ id: string; employeeId?: string }>;

      const nameIds = new Set(names.map((n) => n.id));

      const orphanedEmployees = employees.filter(
        (e) => e.nameId && !nameIds.has(e.nameId),
      );
      results.push({
        name: "Orphaned Employees",
        status: orphanedEmployees.length > 0 ? "Fail" : "Pass",
        details:
          orphanedEmployees.length > 0
            ? `Employees with invalid nameId: ${orphanedEmployees.map((e) => e.employeeCode || e.id).join(", ")}`
            : "All employees have valid name references",
        issueCount: orphanedEmployees.length,
      });

      const payrollIds = new Set(payroll.map((p) => p.id));
      const orphanedPayrollEmps = payrollEmps.filter(
        (pe) => pe.payrollId && !payrollIds.has(pe.payrollId),
      );
      results.push({
        name: "Orphaned Payroll Employees",
        status: orphanedPayrollEmps.length > 0 ? "Fail" : "Pass",
        details:
          orphanedPayrollEmps.length > 0
            ? `${orphanedPayrollEmps.length} payroll_employees with invalid payrollId`
            : "All payroll_employees have valid payroll references",
        issueCount: orphanedPayrollEmps.length,
      });

      const groupIds = new Set(
        (await getDocs(collection(db, "employee_groups"))).docs.map(
          (d) => d.id,
        ),
      );
      const invalidGroups = payrollGroups.filter(
        (pg) => pg.groupId && !groupIds.has(pg.groupId),
      );
      results.push({
        name: "Invalid Payroll Group References",
        status: invalidGroups.length > 0 ? "Warning" : "Pass",
        details:
          invalidGroups.length > 0
            ? `${invalidGroups.length} payroll_groups with invalid groupId`
            : "All payroll_groups have valid group references",
        issueCount: invalidGroups.length,
      });

      const employeeCodes = employees
        .map((e) => e.employeeCode)
        .filter(Boolean) as string[];
      const duplicateCodes = employeeCodes.filter(
        (code, idx) => employeeCodes.indexOf(code) !== idx,
      );
      const uniqueDuplicates = [...new Set(duplicateCodes)];
      results.push({
        name: "Duplicate Employee Codes",
        status: uniqueDuplicates.length > 0 ? "Fail" : "Pass",
        details:
          uniqueDuplicates.length > 0
            ? `Duplicate codes: ${uniqueDuplicates.join(", ")}`
            : "No duplicate employee codes found",
        issueCount: uniqueDuplicates.length,
      });

      const fullNames = employees
        .map((e) =>
          `${e.firstName || ""} ${e.lastName || ""}`.trim().toLowerCase(),
        )
        .filter(Boolean);
      const duplicateNames = fullNames.filter(
        (name, idx) => fullNames.indexOf(name) !== idx,
      );
      const uniqueNameDuplicates = [...new Set(duplicateNames)];
      results.push({
        name: "Duplicate Employee Names",
        status: uniqueNameDuplicates.length > 0 ? "Warning" : "Pass",
        details:
          uniqueNameDuplicates.length > 0
            ? `${uniqueNameDuplicates.length} duplicate names found`
            : "No duplicate employee names found",
        issueCount: uniqueNameDuplicates.length,
      });

      const missingFields = employees.filter(
        (e) => !e.firstName || !e.lastName || !e.employeeCode,
      );
      results.push({
        name: "Missing Required Fields (Employees)",
        status: missingFields.length > 0 ? "Warning" : "Pass",
        details:
          missingFields.length > 0
            ? `${missingFields.length} employees missing required fields`
            : "All employees have required fields",
        issueCount: missingFields.length,
      });

      const missingSalaries = employees.filter(
        (e) => !salaries.some((s) => s.employeeId === e.id),
      );
      results.push({
        name: "Employees Without Salary Records",
        status: missingSalaries.length > 0 ? "Warning" : "Pass",
        details:
          missingSalaries.length > 0
            ? `${missingSalaries.length} employees without salary records`
            : "All employees have salary records",
        issueCount: missingSalaries.length,
      });

      setVerificationResults(results);
      addToast({ type: "success", title: "Verification complete" });
    } catch (e) {
      addToast({ type: "error", title: `Verification failed: ${e}` });
    }
    setVerifying(false);
  };

  return { verificationResults, verifying, runVerification };
}
