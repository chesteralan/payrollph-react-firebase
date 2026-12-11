import { useEffect, useMemo, useState } from "react";
import { collection, getDocs, query, where } from "firebase/firestore";
import { db } from "@/config/firebase";
import { useAuth } from "@/hooks/useAuth";
import { usePermissions } from "@/hooks/usePermissions";
import { loadExcelJS } from "@/utils/lazyExcel";
import { downloadBlob } from "@/utils/exportUtils";
import type {
  BenefitItem,
  EmployeeGroup,
  Payroll,
  PayrollEmployee,
  PayrollEmployeeBenefit,
} from "@/types";

import type {
  BenefitEmployeeDetail,
  BenefitSummary,
} from "./BenefitsUtilizationReportPage.types";

export function useBenefitsUtilizationReport() {
  const { currentCompanyId } = useAuth();
  const { canView } = usePermissions();
  const [selectedMonth, setSelectedMonth] = useState<number>(0);
  const [selectedYear, setSelectedYear] = useState(new Date().getFullYear());
  const [benefits, setBenefits] = useState<BenefitSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [hasGenerated, setHasGenerated] = useState(false);
  const [expandedBenefitId, setExpandedBenefitId] = useState<string | null>(
    null,
  );

  useEffect(() => {
    if (currentCompanyId) {
      setHasGenerated(false);
      setBenefits([]);
    }
  }, [currentCompanyId]);

  const generateReport = async () => {
    if (!currentCompanyId) return;
    setLoading(true);
    setHasGenerated(true);
    setExpandedBenefitId(null);

    try {
      let q = query(
        collection(db, "payroll"),
        where("companyId", "==", currentCompanyId),
      );

      if (selectedMonth > 0) {
        q = query(q, where("month", "==", selectedMonth));
      }
      q = query(q, where("year", "==", selectedYear));

      const payrollSnap = await getDocs(q);
      const payrolls = payrollSnap.docs.map((d) => ({
        id: d.id,
        ...d.data(),
      })) as Payroll[];

      if (payrolls.length === 0) {
        setBenefits([]);
        return;
      }

      const benefitSnap = await getDocs(collection(db, "benefits"));
      const benefitMap = new Map<string, BenefitItem>();
      benefitSnap.docs.forEach((d) => {
        const data = { id: d.id, ...d.data() } as BenefitItem;
        benefitMap.set(data.id, data);
      });

      const groupSnap = await getDocs(
        query(
          collection(db, "groups"),
          where("companyId", "==", currentCompanyId),
        ),
      );
      const groupMap = new Map<string, EmployeeGroup>();
      groupSnap.docs.forEach((d) => {
        const data = { id: d.id, ...d.data() } as EmployeeGroup;
        groupMap.set(data.id, data);
      });

      const benefitSummaryMap = new Map<string, BenefitSummary>();
      const allBenefitEntries: PayrollEmployeeBenefit[] = [];

      for (const payroll of payrolls) {
        const empBenefitSnap = await getDocs(
          query(
            collection(db, "payroll_employee_benefits"),
            where("payrollId", "==", payroll.id),
          ),
        );
        const empBenefits = empBenefitSnap.docs.map((d) => ({
          id: d.id,
          ...d.data(),
        })) as PayrollEmployeeBenefit[];
        allBenefitEntries.push(...empBenefits);

        const empSnap = await getDocs(
          query(
            collection(db, "payroll_employees"),
            where("payrollId", "==", payroll.id),
          ),
        );
        const payrollEmpMap = new Map<string, PayrollEmployee>();
        empSnap.docs.forEach((d) => {
          const data = { id: d.id, ...d.data() } as PayrollEmployee;
          payrollEmpMap.set(data.nameId, data);
        });

        for (const entry of empBenefits) {
          const benefit = benefitMap.get(entry.benefitId);
          const payrollEmp = payrollEmpMap.get(entry.nameId);
          const group = payrollEmp?.groupId
            ? groupMap.get(payrollEmp.groupId)
            : null;
          const period = `${new Date(0, payroll.month - 1).toLocaleString("default", { month: "short" })} ${payroll.year}`;

          const detail: BenefitEmployeeDetail = {
            employeeName: entry.nameId,
            nameId: entry.nameId,
            groupName: group?.name || "Ungrouped",
            employeeShare: entry.employeeShare || 0,
            employerShare: entry.employerShare || 0,
            payrollName: payroll.name,
            period,
          };

          const key = entry.benefitId;
          if (!benefitSummaryMap.has(key)) {
            benefitSummaryMap.set(key, {
              benefitId: key,
              benefitName: benefit?.name || entry.benefitId,
              employeeCount: 0,
              totalEmployeeShare: 0,
              totalEmployerShare: 0,
              totalCost: 0,
              employees: [],
            });
          }

          const summary = benefitSummaryMap.get(key)!;
          summary.employeeCount++;
          summary.totalEmployeeShare += detail.employeeShare;
          summary.totalEmployerShare += detail.employerShare;
          summary.totalCost += detail.employeeShare + detail.employerShare;
          summary.employees.push(detail);
        }
      }

      const result = Array.from(benefitSummaryMap.values());
      result.sort((a, b) => b.totalCost - a.totalCost);
      setBenefits(result);
    } finally {
      setLoading(false);
    }
  };

  const toggleExpand = (benefitId: string) => {
    if (expandedBenefitId === benefitId) {
      setExpandedBenefitId(null);
    } else {
      setExpandedBenefitId(benefitId);
    }
  };

  const totalEE = useMemo(
    () => benefits.reduce((sum, b) => sum + b.totalEmployeeShare, 0),
    [benefits],
  );
  const totalER = useMemo(
    () => benefits.reduce((sum, b) => sum + b.totalEmployerShare, 0),
    [benefits],
  );
  const totalCost = useMemo(
    () => benefits.reduce((sum, b) => sum + b.totalCost, 0),
    [benefits],
  );
  const totalEmployees = useMemo(
    () => benefits.reduce((sum, b) => sum + b.employeeCount, 0),
    [benefits],
  );

  const handleExportXLS = async () => {
    const ExcelJS = await loadExcelJS();
    const workbook = new ExcelJS.Workbook();

    const summarySheet = workbook.addWorksheet("Summary");
    summarySheet.columns = [
      { header: "Benefit", key: "Benefit", width: 30 },
      { header: "Employees Covered", key: "Employees Covered", width: 16 },
      { header: "EE Share", key: "EE Share", width: 15 },
      { header: "ER Share", key: "ER Share", width: 15 },
      { header: "Total Cost", key: "Total Cost", width: 15 },
    ];

    for (const b of benefits) {
      summarySheet.addRow({
        Benefit: b.benefitName,
        "Employees Covered": b.employeeCount,
        "EE Share": b.totalEmployeeShare,
        "ER Share": b.totalEmployerShare,
        "Total Cost": b.totalCost,
      });
    }
    summarySheet.addRow({
      Benefit: "TOTAL",
      "Employees Covered": totalEmployees,
      "EE Share": totalEE,
      "ER Share": totalER,
      "Total Cost": totalCost,
    });

    for (const b of benefits) {
      const sheet = workbook.addWorksheet(b.benefitName.slice(0, 31));
      sheet.columns = [
        { header: "Employee", key: "Employee", width: 25 },
        { header: "Group", key: "Group", width: 20 },
        { header: "Payroll", key: "Payroll", width: 25 },
        { header: "Period", key: "Period", width: 12 },
        { header: "EE Share", key: "EE Share", width: 15 },
        { header: "ER Share", key: "ER Share", width: 15 },
      ];

      for (const e of b.employees) {
        sheet.addRow({
          Employee: e.employeeName,
          Group: e.groupName,
          Payroll: e.payrollName,
          Period: e.period,
          "EE Share": e.employeeShare,
          "ER Share": e.employerShare,
        });
      }
    }

    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buffer], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    downloadBlob(blob, `Benefits_Utilization_${selectedYear}.xlsx`);
  };

  const handleExportCSV = () => {
    const headers = [
      "Benefit",
      "Employees Covered",
      "EE Share",
      "ER Share",
      "Total Cost",
    ];
    const rows = benefits.map((b) => [
      b.benefitName,
      b.employeeCount.toString(),
      b.totalEmployeeShare.toFixed(2),
      b.totalEmployerShare.toFixed(2),
      b.totalCost.toFixed(2),
    ]);

    rows.push([
      "TOTAL",
      totalEmployees.toString(),
      totalEE.toFixed(2),
      totalER.toFixed(2),
      totalCost.toFixed(2),
    ]);

    const csv = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Benefits_Utilization_${selectedYear}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const formatCurrency = (value: number) =>
    value.toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });

  return {
    canView,
    selectedMonth,
    setSelectedMonth,
    selectedYear,
    setSelectedYear,
    benefits,
    loading,
    hasGenerated,
    expandedBenefitId,
    toggleExpand,
    totalEE,
    totalER,
    totalCost,
    totalEmployees,
    handleExportXLS,
    handleExportCSV,
    formatCurrency,
    generateReport,
  };
}
