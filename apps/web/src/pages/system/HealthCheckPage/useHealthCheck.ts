import { useCallback, useEffect, useState } from "react";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
} from "firebase/firestore";
import {
  getMetadata,
  listAll,
  ref,
  type StorageReference,
} from "firebase/storage";
import { db, storage } from "@/config/firebase";
import type {
  CollectionHealth,
  HealthCheckResult,
} from "./HealthCheckPage.types";

const MAJOR_COLLECTIONS = [
  "names",
  "employees",
  "employee_groups",
  "employee_positions",
  "employee_areas",
  "earnings",
  "deductions",
  "benefits",
  "payroll",
  "payroll_templates",
  "payroll_inclusive_dates",
  "payroll_groups",
  "payroll_employees",
  "salaries",
  "dtr_entries",
  "companies",
  "user_accounts",
  "system_audit",
  "backups",
];

const COMMON_QUERIES = [
  {
    name: "Payroll by date range",
    query: "payroll (orderBy date, where companyId)",
    needsComposite: true,
  },
  {
    name: "Employees by company",
    query: "employees (where companyId, orderBy lastName)",
    needsComposite: true,
  },
  {
    name: "Audit log by timestamp",
    query: "system_audit (orderBy timestamp desc)",
    needsComposite: false,
  },
  {
    name: "Payroll by status",
    query: "payroll (where status, orderBy date)",
    needsComposite: true,
  },
  {
    name: "DTR by employee and date",
    query: "dtr_entries (where employeeId, where date)",
    needsComposite: true,
  },
];

export function useHealthCheck() {
  const [loading, setLoading] = useState(false);
  const [lastChecked, setLastChecked] = useState<Date | null>(null);
  const [results, setResults] = useState<HealthCheckResult[]>([]);
  const [collectionHealth, setCollectionHealth] = useState<CollectionHealth[]>(
    [],
  );
  const [storageHealth, setStorageHealth] = useState<{
    accessible: boolean;
    fileCount: number;
    totalSize: number;
    error?: string;
  }>({ accessible: false, fileCount: 0, totalSize: 0 });
  const [authHealth, setAuthHealth] = useState<{
    userCount: number;
    error?: string;
  }>({ userCount: 0 });
  const [overallScore, setOverallScore] = useState<{
    status: "good" | "warning" | "error";
    passCount: number;
    failCount: number;
    warningCount: number;
  }>({ status: "good", passCount: 0, failCount: 0, warningCount: 0 });

  const checkFirebaseConnection =
    useCallback(async (): Promise<HealthCheckResult> => {
      const start = performance.now();
      try {
        const testDoc = {
          test: true,
          timestamp: new Date(),
          _healthCheck: true,
        };
        const docRef = await addDoc(collection(db, "_health_check"), testDoc);
        const responseTime = Math.round(performance.now() - start);

        await deleteDoc(doc(db, "_health_check", docRef.id));

        return {
          name: "Firebase Connection",
          status: "pass",
          message: "Connected and operational",
          details: `Successfully tested read/write operations`,
          responseTime,
        };
      } catch (error) {
        return {
          name: "Firebase Connection",
          status: "fail",
          message: "Connection failed",
          details: error instanceof Error ? error.message : String(error),
        };
      }
    }, []);

  const checkOnlineStatus = useCallback((): HealthCheckResult => {
    const online = navigator.onLine;
    return {
      name: "Network Status",
      status: online ? "pass" : "fail",
      message: online ? "Online" : "Offline",
      details: online
        ? "Browser reports network connectivity"
        : "Browser reports no network connectivity",
    };
  }, []);

  const checkCollections = useCallback(async (): Promise<{
    results: HealthCheckResult[];
    health: CollectionHealth[];
  }> => {
    const results: HealthCheckResult[] = [];
    const health: CollectionHealth[] = [];

    for (const col of MAJOR_COLLECTIONS) {
      try {
        const snap = await getDocs(query(collection(db, col), limit(10000)));
        const count = snap.size;

        let status: "good" | "warning" | "error" = "good";
        let resultStatus: "pass" | "fail" | "warning" = "pass";
        let message = `${count} document${count !== 1 ? "s" : ""}`;

        if (count === 0) {
          status = "warning";
          resultStatus = "warning";
          message += " (empty collection)";
        } else if (count >= 10000) {
          status = "error";
          resultStatus = "warning";
          message += " (large collection, may need optimization)";
        }

        health.push({ name: col, count, status });
        results.push({
          name: `Collection: ${col}`,
          status: resultStatus,
          message,
          details: `Collection has ${count} document${count !== 1 ? "s" : ""}`,
        });
      } catch (error) {
        health.push({ name: col, count: 0, status: "error" });
        results.push({
          name: `Collection: ${col}`,
          status: "fail",
          message: "Unable to access collection",
          details: error instanceof Error ? error.message : String(error),
        });
      }
    }

    return { results, health };
  }, []);

  const checkIndexes = useCallback((): HealthCheckResult[] => {
    return COMMON_QUERIES.map((q) => ({
      name: `Index: ${q.name}`,
      status: q.needsComposite ? "warning" : "pass",
      message: q.needsComposite
        ? "May require composite index"
        : "No composite index needed",
      details: q.query,
    }));
  }, []);

  const checkStorage = useCallback(async (): Promise<{
    result: HealthCheckResult;
    health: typeof storageHealth;
  }> => {
    try {
      const storageRef = ref(storage);
      await listAll(storageRef);

      let totalSize = 0;
      let fileCount = 0;

      const countFiles = async (ref: StorageReference): Promise<void> => {
        const listResult = await listAll(ref);
        fileCount += listResult.items.length;

        for (const item of listResult.items) {
          try {
            const metadata = await getMetadata(item);
            totalSize += metadata.size || 0;
          } catch {
            /* metadata may not exist */
          }
        }

        for (const prefix of listResult.prefixes) {
          await countFiles(prefix);
        }
      };

      await countFiles(storageRef);

      const healthData = { accessible: true, fileCount, totalSize };
      return {
        result: {
          name: "Storage Bucket",
          status: "pass",
          message: `Accessible - ${fileCount} file${fileCount !== 1 ? "s" : ""}`,
          details: `Total size: ${(totalSize / 1024 / 1024).toFixed(2)} MB`,
        },
        health: healthData,
      };
    } catch (error) {
      const healthData = {
        accessible: false,
        fileCount: 0,
        totalSize: 0,
        error: error instanceof Error ? error.message : String(error),
      };
      return {
        result: {
          name: "Storage Bucket",
          status: "warning",
          message: "Unable to access storage",

          details:
            (error instanceof Error ? error.message : String(error)) ||
            "Check storage rules or configuration",
        },
        health: healthData,
      };
    }
  }, []);

  const checkAuth = useCallback(async (): Promise<{
    result: HealthCheckResult;
    health: typeof authHealth;
  }> => {
    try {
      const snap = await getDocs(query(collection(db, "user_accounts")));
      const healthData = { userCount: snap.size };
      return {
        result: {
          name: "Auth / Users",
          status: "pass",
          message: `${snap.size} user${snap.size !== 1 ? "s" : ""} registered`,
          details: `User accounts in user_accounts collection`,
        },
        health: healthData,
      };
    } catch (error) {
      const healthData = {
        userCount: 0,
        error: error instanceof Error ? error.message : String(error),
      };
      return {
        result: {
          name: "Auth / Users",
          status: "warning",
          message: "Unable to fetch user count",

          details:
            (error instanceof Error ? error.message : String(error)) ||
            "Check Firestore rules for user_accounts",
        },
        health: healthData,
      };
    }
  }, []);

  const runHealthCheck = useCallback(async () => {
    setLoading(true);
    setLastChecked(new Date());

    const allResults: HealthCheckResult[] = [];

    const connectionResult = await checkFirebaseConnection();
    allResults.push(connectionResult);

    const onlineResult = checkOnlineStatus();
    allResults.push(onlineResult);

    const { results: collectionResults, health: collHealth } =
      await checkCollections();
    allResults.push(...collectionResults);
    setCollectionHealth(collHealth);

    const indexResults = checkIndexes();
    allResults.push(...indexResults);

    const { result: storageResult, health: storHealth } = await checkStorage();
    allResults.push(storageResult);
    setStorageHealth(storHealth);

    const { result: authResult, health: aHealth } = await checkAuth();
    allResults.push(authResult);
    setAuthHealth(aHealth);

    setResults(allResults);

    const passCount = allResults.filter((r) => r.status === "pass").length;
    const failCount = allResults.filter((r) => r.status === "fail").length;
    const warningCount = allResults.filter(
      (r) => r.status === "warning",
    ).length;

    let status: "good" | "warning" | "error" = "good";
    if (failCount > 0) status = "error";
    else if (warningCount > 0) status = "warning";

    setOverallScore({ status, passCount, failCount, warningCount });
    setLoading(false);
  }, [
    checkAuth,
    checkCollections,
    checkFirebaseConnection,
    checkIndexes,
    checkOnlineStatus,
    checkStorage,
  ]);

  useEffect(() => {
    runHealthCheck();
  }, [runHealthCheck]);

  return {
    loading,
    lastChecked,
    results,
    collectionHealth,
    storageHealth,
    authHealth,
    overallScore,
    runHealthCheck,
  };
}
