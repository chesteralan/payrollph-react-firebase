import { useEffect, useMemo, useState } from "react";
import { collection, getDocs, query, where } from "firebase/firestore";
import { db } from "@/config/firebase";
import { useAuth } from "@/hooks/useAuth";
import { usePermissions } from "@/hooks/usePermissions";
import { exportToXLS } from "@/utils/exportUtils";
import type { Payroll } from "@/types";
import type { GroupSummary, PayrollSummary } from "./PayrollSummaryPage.types";

export function usePayrollSummaryReport() {
  const { currentCompanyId } = useAuth();
  const { canView } = usePermissions();
  const [statusFilter, setStatusFilter] = useState<
    "all" | "draft" | "locked" | "published"
  >("all");
  const [selectedMonth, setSelectedMonth] = useState<number>(0);
  const [selectedYear, setSelectedYear] = useState(new Date().getFullYear());
  const [payrolls, setPayrolls] = useState<PayrollSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [hasGenerated, setHasGenerated] = useState(false);
  const [expandedPayrollId, setExpandedPayrollId] = useState<string | null>(
    null,
  );

  useEffect(() => {
    if (currentCompanyId) {
      setHasGenerated(false);
      setPayrolls([]);
    }
  }, [currentCompanyId]);

  const fetchPayrollDetails = async (
    payroll: Payroll,
  ): Promise<GroupSummary[]> => {
    const empSnap = await getDocs(
      query(
        collection(db, "payroll_employees"),
        where("payrollId", "==", payroll.id),
      ),
    );
    const employees = empSnap.docs.map((d) => ({ id: d.id, ...d.data() })) as {
      id: string;
      groupId?: string;
      grossPay?: number;
      netPay?: number;
    }[];

    const groupMap = new Map<string, GroupSummary>();

    for (const emp of employees) {
      const groupKey = emp.groupId || "ungrouped";
      if (!groupMap.has(groupKey)) {
        groupMap.set(groupKey, {
          groupId: groupKey,
          groupName: emp.groupId || "Ungrouped",
          employeeCount: 0,
          totalGrossPay: 0,
          totalNetPay: 0,
        });
      }
      const group = groupMap.get(groupKey)!;
      group.employeeCount++;
      group.totalGrossPay += emp.grossPay || 0;
      group.totalNetPay += emp.netPay || 0;
    }

    return Array.from(groupMap.values());
  };

  const generateReport = async () => {
    if (!currentCompanyId) return;
    setLoading(true);
    setHasGenerated(true);
    setExpandedPayrollId(null);

    try {
      let q = query(
        collection(db, "payroll"),
        where("companyId", "==", currentCompanyId),
      );

      if (selectedMonth > 0) {
        q = query(q, where("month", "==", selectedMonth));
      }
      q = query(q, where("year", "==", selectedYear));

      const snap = await getDocs(q);
      let results = snap.docs.map((d) => ({
        id: d.id,
        ...d.data(),
      })) as Payroll[];

      results = results.filter((p) => {
        if (statusFilter === "all") return true;
        if (statusFilter === "published") return p.status === "published";
        if (statusFilter === "locked")
          return p.isLocked && p.status !== "published";
        if (statusFilter === "draft") return !p.isLocked;
        return true;
      });

      const summaries: PayrollSummary[] = [];
      for (const payroll of results) {
        const empSnap = await getDocs(
          query(
            collection(db, "payroll_employees"),
            where("payrollId", "==", payroll.id),
          ),
        );
        const employees = empSnap.docs.map((d) => ({
          id: d.id,
          ...d.data(),
        })) as {
          id: string;
          groupId?: string;
          grossPay?: number;
          netPay?: number;
        }[];

        const groups = await fetchPayrollDetails(payroll);

        summaries.push({
          ...payroll,
          employeeCount: employees.length,
          grossPay: employees.reduce((sum, e) => sum + (e.grossPay || 0), 0),
          netPay: employees.reduce((sum, e) => sum + (e.netPay || 0), 0),
          groups,
          periodStart: "",
          periodEnd: "",
          totalGrossPay: employees.reduce(
            (sum, e) => sum + (e.grossPay || 0),
            0,
          ),
          totalDeductions: 0,
          totalNetPay: employees.reduce((sum, e) => sum + (e.netPay || 0), 0),
        });
      }

      summaries.sort((a, b) => {
        const dateA = new Date(a.year, a.month - 1).getTime();
        const dateB = new Date(b.year, b.month - 1).getTime();
        return dateB - dateA;
      });

      setPayrolls(summaries);
    } finally {
      setLoading(false);
    }
  };

  const toggleExpand = async (payrollId: string) => {
    if (expandedPayrollId === payrollId) {
      setExpandedPayrollId(null);
    } else {
      setExpandedPayrollId(payrollId);
    }
  };

  const totalGross = useMemo(
    () => payrolls.reduce((sum, p) => sum + p.grossPay, 0),
    [payrolls],
  );
  const totalNet = useMemo(
    () => payrolls.reduce((sum, p) => sum + p.netPay, 0),
    [payrolls],
  );
  const totalEmployees = useMemo(
    () => payrolls.reduce((sum, p) => sum + p.employeeCount, 0),
    [payrolls],
  );

  const handleExportXLS = async () => {
    const data = [
      ...payrolls.map((p) => ({
        "Payroll Name": p.name,
        Period: `${new Date(0, p.month - 1).toLocaleString("default", { month: "long" })} ${p.year}`,
        Status: p.status,
        Employees: p.employeeCount,
        "Gross Pay": p.grossPay,
        "Net Pay": p.netPay,
      })),
      {
        "Payroll Name": "TOTAL",
        Period: "",
        Status: "",
        Employees: totalEmployees,
        "Gross Pay": totalGross,
        "Net Pay": totalNet,
      },
    ];

    await exportToXLS(data, {
      filename: `Payroll_Summary_${selectedYear}`,
      sheetName: "Payroll Summary",
      includeTimestamp: false,
      columns: [
        { header: "Payroll Name", key: "Payroll Name", width: 30 },
        { header: "Period", key: "Period", width: 20 },
        { header: "Status", key: "Status", width: 12 },
        { header: "Employees", key: "Employees", width: 10 },
        { header: "Gross Pay", key: "Gross Pay", width: 15 },
        { header: "Net Pay", key: "Net Pay", width: 15 },
      ],
    });
  };

  const handleExportCSV = () => {
    const headers = [
      "Payroll Name",
      "Period",
      "Status",
      "Employees",
      "Gross Pay",
      "Net Pay",
    ];
    const rows = payrolls.map((p) => [
      p.name,
      `${new Date(0, p.month - 1).toLocaleString("default", { month: "long" })} ${p.year}`,
      p.status,
      p.employeeCount.toString(),
      p.grossPay.toFixed(2),
      p.netPay.toFixed(2),
    ]);

    rows.push([
      "TOTAL",
      "",
      "",
      totalEmployees.toString(),
      totalGross.toFixed(2),
      totalNet.toFixed(2),
    ]);

    const csv = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Payroll_Summary_${selectedYear}.csv`;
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
    statusFilter,
    setStatusFilter,
    selectedMonth,
    setSelectedMonth,
    selectedYear,
    setSelectedYear,
    payrolls,
    loading,
    hasGenerated,
    expandedPayrollId,
    toggleExpand,
    totalGross,
    totalNet,
    totalEmployees,
    handleExportXLS,
    handleExportCSV,
    formatCurrency,
    generateReport,
  };
}
