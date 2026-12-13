import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { doc, updateDoc } from "firebase/firestore";
import { db } from "@/config/firebase";
import { useToast } from "@/hooks/useToast";
import type {
  Payroll,
  PayrollEmployee,
  PayrollValidationError,
  Term,
} from "@/types";
import type { ProcessingRow } from "../PayrollDetailPage.types";
import { loadPayrollDetail } from "./payrollDetailLoader";
import { savePayrollStage } from "./savePayrollStage";
import { validatePayrollRows } from "./payrollValidation";

const STAGES = [
  "dtr",
  "salaries",
  "earnings",
  "benefits",
  "deductions",
  "summary",
  "output",
];

export function usePayrollDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { addToast } = useToast();
  const [payroll, setPayroll] = useState<Payroll | null>(null);
  const [activeStage, setActiveStage] = useState("dtr");
  const [loading, setLoading] = useState(true);
  const [employees, setEmployees] = useState<PayrollEmployee[]>([]);
  const [rows, setRows] = useState<ProcessingRow[]>([]);
  const [earningsList, setEarningsList] = useState<
    { id: string; name: string }[]
  >([]);
  const [deductionsList, setDeductionsList] = useState<
    { id: string; name: string }[]
  >([]);
  const [benefitsList, setBenefitsList] = useState<
    { id: string; name: string }[]
  >([]);
  const [earningData, setEarningData] = useState<
    Map<string, Map<string, number>>
  >(new Map());
  const [deductionData, setDeductionData] = useState<
    Map<string, Map<string, number>>
  >(new Map());
  const [benefitData, setBenefitData] = useState<
    Map<string, Map<string, { employeeShare: number; employerShare: number }>>
  >(new Map());
  const [saving, setSaving] = useState(false);
  const [showValidation, setShowValidation] = useState(false);
  const [validationErrors, setValidationErrors] = useState<
    PayrollValidationError[]
  >([]);
  const [defaultWorkdays, setDefaultWorkdays] = useState(22);
  const [actualWorkdays, setActualWorkdays] = useState<number | null>(null);
  const [company, setCompany] = useState<{
    name: string;
    address?: string;
    tin?: string;
    printHeader?: string;
    printFooter?: string;
  } | null>(null);
  const [term, setTerm] = useState<Term | null>(null);
  const [startDate, setStartDate] = useState<string | null>(null);
  const [endDate, setEndDate] = useState<string | null>(null);

  const loadPayroll = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    try {
      const data = await loadPayrollDetail(id);
      setPayroll(data.payroll);
      setTerm(data.term);
      setCompany(data.company);
      setDefaultWorkdays(data.defaultWorkdays);
      setActualWorkdays(data.actualWorkdays);
      setEmployees(data.employees);
      setStartDate(data.startDate);
      setEndDate(data.endDate);
      setEarningsList(data.earningsList);
      setDeductionsList(data.deductionsList);
      setBenefitsList(data.benefitsList);
      setRows(data.rows);
      setEarningData(data.earningData);
      setDeductionData(data.deductionData);
      setBenefitData(data.benefitData);
    } finally {
      setLoading(false);
    }
  }, [id]);

  const loadPayrollRef = useRef(loadPayroll);
  loadPayrollRef.current = loadPayroll;

  useEffect(() => {
    if (id) loadPayrollRef.current();
  }, [id]);

  const recalculateSalaries = useCallback(
    (updatedRows: ProcessingRow[], workdays: number) => {
      return updatedRows.map((row) => {
        const effectiveWorkdays = actualWorkdays ?? workdays;
        const ratePerDay = row.basicSalary / effectiveWorkdays;
        const salaryAmount = ratePerDay * row.daysWorked;
        return { ...row, ratePerDay, salaryAmount };
      });
    },
    [actualWorkdays],
  );

  const toggleLock = async () => {
    if (!payroll || !id) return;
    const newLocked = !payroll.isLocked;
    await updateDoc(doc(db, "payroll", id), { isLocked: newLocked });
    setPayroll({ ...payroll, isLocked: newLocked });
    addToast({
      type: "info",
      title: newLocked ? "Payroll locked" : "Payroll unlocked",
      message: payroll.name,
    });
  };

  const getEmployeeGross = useCallback(
    (row: ProcessingRow) => {
      const earnings = Array.from(
        earningData.get(row.nameId)?.values() || [],
      ).reduce((s, v) => s + v, 0);
      return row.salaryAmount + earnings;
    },
    [earningData],
  );

  const getEmployeeNet = useCallback(
    (row: ProcessingRow) => {
      const deductions = Array.from(
        deductionData.get(row.nameId)?.values() || [],
      ).reduce((s, v) => s + v, 0);
      const benefits = Array.from(
        benefitData.get(row.nameId)?.values() || [],
      ).reduce((s, v) => s + v.employeeShare, 0);
      return getEmployeeGross(row) - deductions - benefits;
    },
    [deductionData, benefitData, getEmployeeGross],
  );

  const getEarningTotal = useCallback(
    (earningId: string) => {
      let total = 0;
      earningData.forEach((empEarnings) => {
        total += empEarnings.get(earningId) || 0;
      });
      return total;
    },
    [earningData],
  );

  const getDeductionTotal = useCallback(
    (deductionId: string) => {
      let total = 0;
      deductionData.forEach((empDeductions) => {
        total += empDeductions.get(deductionId) || 0;
      });
      return total;
    },
    [deductionData],
  );

  const validatePayroll = useCallback(
    (): PayrollValidationError[] =>
      validatePayrollRows({
        rows,
        earningData,
        deductionData,
        benefitData,
        earningsList,
        deductionsList,
        benefitsList,
        getEmployeeNet,
      }),
    [
      rows,
      earningData,
      deductionData,
      benefitData,
      earningsList,
      deductionsList,
      benefitsList,
      getEmployeeNet,
    ],
  );

  const handlePublish = async () => {
    if (!id || !payroll) return;

    const errors = validatePayroll();
    setValidationErrors(errors);
    setShowValidation(true);

    const hasErrors = errors.some((e) => e.severity === "error");
    if (hasErrors) {
      addToast({
        type: "error",
        title: "Validation failed",
        message: "Please fix all errors before publishing",
      });
      return;
    }

    if (
      !confirm(
        "Publish this payroll? This will finalize all calculations and make it read-only.",
      )
    ) {
      return;
    }

    try {
      await updateDoc(doc(db, "payroll", id), {
        isPublished: true,
        status: "published",
        publishedAt: new Date(),
        isLocked: true,
      });
      setPayroll({
        ...payroll,
        isPublished: true,
        status: "published",
        publishedAt: new Date(),
        isLocked: true,
      });
      addToast({
        type: "success",
        title: "Payroll published",
        message: `${payroll.name} has been finalized`,
      });
    } catch (err) {
      addToast({
        type: "error",
        title: "Failed to publish",
        message: String(err),
      });
    }
  };

  const updateRow = useCallback(
    (nameId: string, field: keyof ProcessingRow, value: number) => {
      setRows((prev) => {
        const updated = prev.map((r) =>
          r.nameId === nameId ? { ...r, [field]: value } : r,
        );
        return recalculateSalaries(updated, defaultWorkdays);
      });
    },
    [defaultWorkdays, recalculateSalaries],
  );

  const updateEarning = (nameId: string, earningId: string, value: number) => {
    setEarningData((prev) => {
      const next = new Map(prev);
      const empMap = new Map(next.get(nameId) || new Map());
      empMap.set(earningId, value);
      next.set(nameId, empMap);
      return next;
    });
  };

  const updateDeduction = (
    nameId: string,
    deductionId: string,
    value: number,
  ) => {
    setDeductionData((prev) => {
      const next = new Map(prev);
      const empMap = new Map(next.get(nameId) || new Map());
      empMap.set(deductionId, value);
      next.set(nameId, empMap);
      return next;
    });
  };

  const updateBenefit = (
    nameId: string,
    benefitId: string,
    employeeShare: number,
    employerShare: number,
  ) => {
    setBenefitData((prev) => {
      const next = new Map(prev);
      const empMap = new Map(next.get(nameId) || new Map());
      empMap.set(benefitId, { employeeShare, employerShare });
      next.set(nameId, empMap);
      return next;
    });
  };

  const handleSaveStage = async () => {
    if (!id || saving) return;
    setSaving(true);
    try {
      await savePayrollStage({
        payrollId: id,
        rows,
        employees,
        earningData,
        deductionData,
        benefitData,
        getEmployeeGross,
        getEmployeeNet,
      });
      addToast({
        type: "success",
        title: "Saved",
        message: "All changes have been saved",
      });
    } finally {
      setSaving(false);
    }
  };

  return {
    STAGES,
    payroll,
    activeStage,
    setActiveStage,
    loading,
    rows,
    earningsList,
    deductionsList,
    benefitsList,
    earningData,
    deductionData,
    benefitData,
    saving,
    showValidation,
    setShowValidation,
    validationErrors,
    company,
    startDate,
    endDate,
    actualWorkdays,
    defaultWorkdays,
    term,
    navigate,
    toggleLock,
    handlePublish,
    handleSaveStage,
    updateRow,
    updateEarning,
    updateDeduction,
    updateBenefit,
    getEarningTotal,
    getDeductionTotal,
    getEmployeeGross,
    getEmployeeNet,
  };
}
