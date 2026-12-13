import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  where,
} from "firebase/firestore";
import { db } from "@/config/firebase";
import { calculateWorkingDaysSync } from "@/utils/calendarUtils";
import type { Payroll, PayrollEmployee, Term } from "@/types";
import type { CalendarEntry } from "@/types/system";
import type { ProcessingRow } from "../PayrollDetailPage.types";

export interface PayrollDetailData {
  payroll: Payroll | null;
  term: Term | null;
  company: {
    name: string;
    address?: string;
    tin?: string;
    printHeader?: string;
    printFooter?: string;
  } | null;
  defaultWorkdays: number;
  actualWorkdays: number | null;
  employees: PayrollEmployee[];
  startDate: string | null;
  endDate: string | null;
  earningsList: { id: string; name: string }[];
  deductionsList: { id: string; name: string }[];
  benefitsList: { id: string; name: string }[];
  rows: ProcessingRow[];
  earningData: Map<string, Map<string, number>>;
  deductionData: Map<string, Map<string, number>>;
  benefitData: Map<
    string,
    Map<string, { employeeShare: number; employerShare: number }>
  >;
}

interface InclusiveDateRow {
  startDate?: string;
  endDate?: string;
}

interface DtrRow {
  employeeId?: string;
  date?: string;
  hoursWorked?: number;
  overtimeHours?: number;
  lateHours?: number;
  absenceType?: string;
}

/**
 * Load everything the payroll detail page needs in one pass and return plain
 * data for the hook to apply to state.
 */
export async function loadPayrollDetail(
  id: string,
): Promise<PayrollDetailData> {
  const [
    payrollSnap,
    empSnap,
    earningsSnap,
    deductionsSnap,
    benefitsSnap,
    inclusiveDatesSnap,
  ] = await Promise.all([
    getDoc(doc(db, "payroll", id)),
    getDocs(
      query(collection(db, "payroll_employees"), where("payrollId", "==", id)),
    ),
    getDocs(query(collection(db, "earnings"))),
    getDocs(query(collection(db, "deductions"))),
    getDocs(query(collection(db, "benefits"))),
    getDocs(
      query(
        collection(db, "payroll_inclusive_dates"),
        where("payrollId", "==", id),
      ),
    ),
  ]);

  const payrollCompanyId = payrollSnap.exists()
    ? String(
        (payrollSnap.data() as Record<string, unknown>)?.companyId || "global",
      )
    : "global";
  const calendarSnap = await getDocs(
    query(
      collection(db, "calendar"),
      where("companyId", "==", payrollCompanyId),
    ),
  );

  let payroll: Payroll | null = null;
  let term: Term | null = null;
  let company: PayrollDetailData["company"] = null;
  let defaultWorkdays = 22;
  let actualWorkdays: number | null = null;

  if (payrollSnap.exists()) {
    payroll = { id: payrollSnap.id, ...payrollSnap.data() } as Payroll;

    if (payroll.termId) {
      const termSnap = await getDoc(doc(db, "payroll_terms", payroll.termId));
      if (termSnap.exists()) {
        term = { id: termSnap.id, ...termSnap.data() } as Term;
      }
    }

    const companySnap = await getDoc(doc(db, "companies", payroll.companyId));
    if (companySnap.exists()) {
      const companyData = companySnap.data() as {
        defaultWorkdays?: number;
        name?: string;
        address?: string;
        tin?: string;
        printHeader?: string;
        printFooter?: string;
      };
      defaultWorkdays = companyData.defaultWorkdays || 22;
      company = {
        name: companyData.name || "",
        address: companyData.address,
        tin: companyData.tin,
        printHeader: companyData.printHeader,
        printFooter: companyData.printFooter,
      };
    }

    const inclusiveDateData = inclusiveDatesSnap.docs
      .map((d) => d.data() as InclusiveDateRow)
      .find(Boolean);
    if (inclusiveDateData?.startDate && inclusiveDateData?.endDate) {
      const calendarEntries = calendarSnap.docs.map(
        (d) =>
          ({
            id: d.id,
            ...d.data(),
          }) as CalendarEntry & { isPaid?: boolean },
      );
      actualWorkdays = calculateWorkingDaysSync(
        inclusiveDateData.startDate,
        inclusiveDateData.endDate,
        calendarEntries,
      ).totalWorkingDays;
    }
  }

  const employees = empSnap.docs.map((d) => ({
    id: d.id,
    ...d.data(),
  })) as PayrollEmployee[];

  const dateRange = inclusiveDatesSnap.docs
    .map((d) => d.data() as InclusiveDateRow)
    .find(Boolean);
  const startDate = dateRange?.startDate || null;
  const endDate = dateRange?.endDate || null;

  const dtrData = new Map<
    string,
    {
      daysWorked: number;
      absences: number;
      lateHours: number;
      overtimeHours: number;
    }
  >();
  if (startDate && endDate && employees.length > 0) {
    const dtrSnap = await getDocs(
      query(
        collection(db, "dtr_entries"),
        where("employeeId", "in", employees.map((e) => e.nameId).slice(0, 10)),
      ),
    );
    const filteredEntries = dtrSnap.docs
      .map((d) => d.data() as DtrRow)
      .filter((e) => e.date && e.date >= startDate && e.date <= endDate);
    for (const entry of filteredEntries) {
      const empKey = entry.employeeId || "";
      if (!dtrData.has(empKey)) {
        dtrData.set(empKey, {
          daysWorked: 0,
          absences: 0,
          lateHours: 0,
          overtimeHours: 0,
        });
      }
      const current = dtrData.get(empKey)!;
      if ((entry.hoursWorked || 0) > 0) current.daysWorked++;
      if (entry.absenceType) current.absences++;
      current.lateHours += entry.lateHours || 0;
      current.overtimeHours += entry.overtimeHours || 0;
    }
  }

  const earningsList = earningsSnap.docs.map((d) => ({
    id: d.id,
    ...(d.data() as { name: string }),
  }));
  const deductionsList = deductionsSnap.docs.map((d) => ({
    id: d.id,
    ...(d.data() as { name: string }),
  }));
  const benefitsList = benefitsSnap.docs.map((d) => ({
    id: d.id,
    ...(d.data() as { name: string }),
  }));

  const rows: ProcessingRow[] = [];
  const effectiveWorkdays = actualWorkdays ?? defaultWorkdays;
  for (const emp of employees) {
    const basicSalary = emp.basicSalary || 0;
    const ratePerDay = basicSalary / effectiveWorkdays;
    const empDtr = dtrData.get(emp.nameId || "");
    const daysWorked = empDtr?.daysWorked ?? emp.daysWorked ?? 0;
    const absences = empDtr?.absences ?? emp.absences ?? 0;
    const lateHours = empDtr?.lateHours
      ? Math.round(empDtr.lateHours * 100) / 100
      : (emp.lateHours ?? 0);
    const overtimeHours = empDtr?.overtimeHours
      ? Math.round(empDtr.overtimeHours * 100) / 100
      : (emp.overtimeHours ?? 0);
    const salaryAmount = ratePerDay * daysWorked;

    rows.push({
      nameId: emp.nameId,
      employeeCode: emp.nameId.substring(0, 6),
      firstName: "",
      lastName: emp.nameId,
      groupId: emp.groupId || "",
      positionId: emp.positionId || "",
      areaId: emp.areaId || "",
      daysWorked,
      absences,
      lateHours,
      overtimeHours,
      basicSalary,
      ratePerDay,
      salaryAmount,
    });
  }

  const earningData = new Map<string, Map<string, number>>();
  const deductionData = new Map<string, Map<string, number>>();
  const benefitData = new Map<
    string,
    Map<string, { employeeShare: number; employerShare: number }>
  >();
  for (const emp of employees) {
    earningData.set(emp.nameId, new Map());
    deductionData.set(emp.nameId, new Map());
    benefitData.set(emp.nameId, new Map());
  }

  return {
    payroll,
    term,
    company,
    defaultWorkdays,
    actualWorkdays,
    employees,
    startDate,
    endDate,
    earningsList,
    deductionsList,
    benefitsList,
    rows,
    earningData,
    deductionData,
    benefitData,
  };
}
