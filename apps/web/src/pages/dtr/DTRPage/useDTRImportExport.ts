import { useRef, useState } from "react";
import type { ChangeEvent } from "react";
import {
  addDoc,
  collection,
  doc,
  getDocs,
  query,
  updateDoc,
  where,
} from "firebase/firestore";
import { db } from "@/config/firebase";
import { useToast } from "@/hooks/useToast";
import type { Employee } from "@/types/employee";
import type { DTREntry } from "@/types/dtr";
import { calcHours } from "./DTRComputation";
import { MONTH_NAMES } from "@/utils/calendarUtils";

interface Params {
  allMonthEntries: (DTREntry & {
    employeeName?: string;
    employeeCode?: string;
  })[];
  dtrEntries: DTREntry[];
  employees: (Employee & { name?: string })[];
  selectedEmployeeId: string;
  selectedMonth: number;
  selectedYear: number;
  onImported: () => void;
}

export function useDTRImportExport({
  allMonthEntries,
  dtrEntries,
  employees,
  selectedEmployeeId,
  selectedMonth,
  selectedYear,
  onImported,
}: Params) {
  const { addToast } = useToast();
  const [showImportModal, setShowImportModal] = useState(false);
  const [importPreview, setImportPreview] = useState<Partial<DTREntry>[]>([]);
  const [importErrors, setImportErrors] = useState<string[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleExport = () => {
    const headers = [
      "Employee",
      "Code",
      "Date",
      "Time In",
      "Time Out",
      "Hours Worked",
      "Overtime",
      "Late",
      "Absence Type",
      "Reason",
      "Notes",
    ];
    const rows = allMonthEntries.map((e) => [
      e.employeeName || "",
      e.employeeCode || "",
      e.date,
      e.timeIn || "",
      e.timeOut || "",
      e.hoursWorked,
      e.overtimeHours,
      e.lateHours,
      e.absenceType || "",
      e.absenceReason || "",
      e.notes || "",
    ]);
    if (selectedEmployeeId) {
      const emp = employees.find((e) => e.id === selectedEmployeeId);
      const empEntries = dtrEntries.map((e) => [
        emp?.name || "",
        emp?.employeeCode || "",
        e.date,
        e.timeIn || "",
        e.timeOut || "",
        e.hoursWorked,
        e.overtimeHours,
        e.lateHours,
        e.absenceType || "",
        e.absenceReason || "",
        e.notes || "",
      ]);
      rows.length = 0;
      rows.push(...empEntries);
    }
    const csv = [
      headers.join(","),
      ...rows.map((r) => r.map((v) => `"${v}"`).join(",")),
    ].join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `DTR_${MONTH_NAMES[selectedMonth]}_${selectedYear}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    addToast({ type: "success", title: "DTR exported" });
  };

  const handleFileSelect = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const lines = text.split("\n").filter((l) => l.trim());
    if (lines.length < 2) {
      addToast({ type: "error", title: "Empty file" });
      return;
    }
    const headers = lines[0]!.split(",").map((h) => h.trim().replace(/"/g, ""));
    const preview: Partial<DTREntry>[] = [];
    const errors: string[] = [];
    const nameToId = new Map<string, string>();
    employees.forEach((emp) =>
      nameToId.set((emp.name || "").toLowerCase(), emp.id),
    );
    for (let i = 1; i < lines.length; i++) {
      const values = lines[i]!.split(",").map((v) =>
        v.trim().replace(/"/g, ""),
      );
      if (values.length < 3) {
        errors.push(`Line ${i + 1}: Too few columns`);
        continue;
      }
      const row: Record<string, string> = {};
      headers.forEach((h, idx) => {
        row[h] = values[idx] || "";
      });
      const empName = (row["Employee"] || "").toLowerCase();
      const employeeId =
        nameToId.get(empName) ||
        employees.find((e) => e.employeeCode === row["Code"])?.id;
      if (!employeeId) {
        errors.push(`Line ${i + 1}: Employee "${row["Employee"]}" not found`);
        continue;
      }
      if (!row["Date"] || !/^\d{4}-\d{2}-\d{2}$/.test(row["Date"])) {
        errors.push(`Line ${i + 1}: Invalid date "${row["Date"]}"`);
        continue;
      }
      const ti = row["Time In"] || undefined;
      const to = row["Time Out"] || undefined;
      const hw = ti && to ? calcHours(ti, to) : 0;
      preview.push({
        employeeId,
        date: row["Date"],
        timeIn: ti,
        timeOut: to,
        hoursWorked: hw,
        overtimeHours: Number(row["Overtime"] || 0),
        lateHours: Number(row["Late"] || 0),
        absenceType: (row["Absence Type"] || undefined) as
          DTREntry["absenceType"] | undefined,
        absenceReason: row["Reason"] || undefined,
        notes: row["Notes"] || undefined,
      });
    }
    setImportPreview(preview);
    setImportErrors(errors);
    setShowImportModal(true);
  };

  const handleImport = async () => {
    try {
      let success = 0;
      for (const entry of importPreview) {
        if (!entry.employeeId || !entry.date) continue;
        const existing = await getDocs(
          query(
            collection(db, "dtr_entries"),
            where("employeeId", "==", entry.employeeId),
            where("date", "==", entry.date),
          ),
        );
        if (!existing.empty && existing.docs[0]) {
          await updateDoc(doc(db, "dtr_entries", existing.docs[0].id), {
            ...entry,
            updatedAt: new Date(),
          });
        } else {
          await addDoc(collection(db, "dtr_entries"), {
            ...entry,
            createdAt: new Date(),
            updatedAt: new Date(),
          });
        }
        success++;
      }
      setShowImportModal(false);
      setImportPreview([]);
      setImportErrors([]);
      if (fileInputRef.current) fileInputRef.current.value = "";
      onImported();
      addToast({ type: "success", title: `Imported ${success} entries` });
    } catch {
      addToast({ type: "error", title: "Failed to import DTR entries" });
    }
  };

  return {
    showImportModal,
    setShowImportModal,
    importPreview,
    importErrors,
    fileInputRef,
    handleExport,
    handleFileSelect,
    handleImport,
  };
}
