import { useState } from "react";
import {
  collection,
  doc,
  getDocs,
  query,
  where,
  writeBatch,
} from "firebase/firestore";
import { db } from "@/config/firebase";
import { useToast } from "@/hooks/useToast";
import type { CleanupResult } from "./DatabasePage.types";

export function useDatabaseCleanup(onComplete: () => void) {
  const { addToast } = useToast();
  const [cleanupLoading, setCleanupLoading] = useState("");
  const [cleanupResults, setCleanupResults] = useState<CleanupResult[]>([]);
  const [dtrMonths, setDtrMonths] = useState(6);
  const [softDeleteDays, setSoftDeleteDays] = useState(30);
  const [archiveYears, setArchiveYears] = useState(2);

  const runCleanup = async (operation: string) => {
    setCleanupLoading(operation);
    const startTime = Date.now();
    let count = 0;
    try {
      const batch = writeBatch(db);
      let processed = 0;

      if (operation === "orphaned") {
        const [employeesSnap, namesSnap, payrollSnap] = await Promise.all([
          getDocs(collection(db, "employees")),
          getDocs(collection(db, "names")),
          getDocs(collection(db, "payroll")),
          getDocs(collection(db, "payroll_employees")),
        ]);
        const names = namesSnap.docs.map((d) => d.id);
        const nameSet = new Set(names);
        const payroll = payrollSnap.docs.map((d) => d.id);
        const payrollSet = new Set(payroll);

        employeesSnap.docs.forEach((d) => {
          const data = d.data();
          if (data.nameId && !nameSet.has(data.nameId)) {
            batch.delete(d.ref);
            processed++;
          }
        });

        const payrollEmpsSnap = await getDocs(
          collection(db, "payroll_employees"),
        );
        payrollEmpsSnap.docs.forEach((d) => {
          const data = d.data();
          if (data.payrollId && !payrollSet.has(data.payrollId)) {
            batch.delete(d.ref);
            processed++;
          }
        });
      } else if (operation === "duplicates") {
        const snap = await getDocs(collection(db, "names"));
        const names = snap.docs.map((d) => ({
          id: d.id,
          ...d.data(),
        })) as Array<{ id: string; name?: string }>;
        const seen = new Set<string>();
        const toDelete: string[] = [];
        names.forEach((n) => {
          const nameKey = (n.name || "").toLowerCase().trim();
          if (nameKey && seen.has(nameKey)) {
            toDelete.push(n.id);
          } else if (nameKey) {
            seen.add(nameKey);
          }
        });
        toDelete.forEach((id) => {
          batch.delete(doc(db, "names", id));
          processed++;
        });
      } else if (operation === "oldDtr") {
        const cutoff = new Date();
        cutoff.setMonth(cutoff.getMonth() - dtrMonths);
        const snap = await getDocs(collection(db, "dtr_entries"));
        snap.docs.forEach((d) => {
          const data = d.data();
          const entryDate = data.date?.toDate
            ? data.date.toDate()
            : new Date(data.date);
          if (entryDate < cutoff) {
            batch.delete(d.ref);
            processed++;
          }
        });
      } else if (operation === "expiredLeave") {
        const snap = await getDocs(collection(db, "leave_applications"));
        const now = new Date();
        snap.docs.forEach((d) => {
          const data = d.data();
          if (data.status === "approved" || data.status === "pending") {
            const endDate = data.endDate?.toDate
              ? data.endDate.toDate()
              : new Date(data.endDate);
            if (endDate && endDate < now) {
              batch.update(d.ref, { status: "expired", updatedAt: new Date() });
              processed++;
            }
          }
        });
      } else if (operation === "softDeleted") {
        const cutoff = new Date();
        cutoff.setDate(cutoff.getDate() - softDeleteDays);
        const collections = [
          "employees",
          "names",
          "earnings",
          "deductions",
          "benefits",
          "payroll",
        ];
        await Promise.all(
          collections.map(async (col) => {
            const snap = await getDocs(collection(db, col));
            snap.docs.forEach((d) => {
              const data = d.data();
              if (data.isDeleted && data.deletedAt?.toDate() < cutoff) {
                batch.delete(d.ref);
                processed++;
              }
            });
          }),
        );
      } else if (operation === "archivePayroll") {
        const cutoffYear = new Date().getFullYear() - archiveYears;
        const payrollSnap = await getDocs(collection(db, "payroll"));
        const toArchive: string[] = [];

        payrollSnap.docs.forEach((d) => {
          const data = d.data();
          if (data.year && data.year < cutoffYear) {
            toArchive.push(d.id);
          }
        });

        for (const payrollId of toArchive) {
          const payrollRef = doc(db, "payroll", payrollId);
          batch.update(payrollRef, {
            isArchived: true,
            archivedAt: new Date(),
          });
          processed++;

          const relatedCollections = [
            { col: "payroll_employees", field: "payrollId" },
            { col: "payroll_employee_earnings", field: "payrollId" },
            { col: "payroll_employee_deductions", field: "payrollId" },
            { col: "payroll_employee_benefits", field: "payrollId" },
            { col: "payroll_employee_salaries", field: "payrollId" },
          ];

          for (const { col, field } of relatedCollections) {
            const snap = await getDocs(
              query(collection(db, col), where(field, "==", payrollId)),
            );
            snap.docs.forEach((d) => {
              batch.update(d.ref, {
                isArchived: true,
                archivedAt: new Date(),
              });
              processed++;
            });
          }
        }
      }

      if (processed > 0) {
        await batch.commit();
      }
      count = processed;
      const timeTaken = Date.now() - startTime;
      setCleanupResults((prev) => [
        ...prev,
        { name: operation, count, time: timeTaken, success: true },
      ]);
      addToast({
        type: "success",
        title: `Cleanup complete: ${count} records processed`,
      });
      onComplete();
    } catch (e) {
      const timeTaken = Date.now() - startTime;
      setCleanupResults((prev) => [
        ...prev,
        { name: operation, count: 0, time: timeTaken, success: false },
      ]);
      addToast({ type: "error", title: `Cleanup failed: ${e}` });
    }
    setCleanupLoading("");
  };

  return {
    cleanupLoading,
    cleanupResults,
    dtrMonths,
    setDtrMonths,
    softDeleteDays,
    setSoftDeleteDays,
    archiveYears,
    setArchiveYears,
    runCleanup,
  };
}
