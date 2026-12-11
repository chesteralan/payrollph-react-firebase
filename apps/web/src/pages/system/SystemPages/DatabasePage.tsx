import { useCallback, useEffect, useState } from "react";
import {
  addDoc,
  collection,
  getDocs,
  orderBy,
  query,
} from "firebase/firestore";
import { db } from "@/config/firebase";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { usePermissions } from "@/hooks/usePermissions";
import { useToast } from "@/hooks/useToast";
import { Download, Save } from "lucide-react";
import { COLLECTIONS } from "./SystemPages.constants";
import { CollectionStatsTable } from "./CollectionStatsTable";
import { BackupHistoryTable } from "./BackupHistoryTable";
import { VerificationResultsTable } from "./VerificationResultsTable";
import { DataCleanupSection } from "./DataCleanupSection";
import { useDatabaseVerification } from "./useDatabaseVerification";
import { useDatabaseCleanup } from "./useDatabaseCleanup";
import type { Backup } from "./DatabasePage.types";

export function DatabasePage() {
  const { canView, canAdd } = usePermissions();
  const { addToast } = useToast();
  const [stats, setStats] = useState<Record<string, number>>({});
  const [backups, setBackups] = useState<Backup[]>([]);
  const [loading, setLoading] = useState(true);
  const [backupLoading, setBackupLoading] = useState(false);
  const [exportLoading, setExportLoading] = useState("");
  const [selectedCollection, setSelectedCollection] = useState("");

  const fetchStats = useCallback(async () => {
    setLoading(true);
    const counts: Record<string, number> = {};
    await Promise.all(
      COLLECTIONS.map(async (col) => {
        try {
          const snap = await getDocs(collection(db, col));
          counts[col] = snap.size;
        } catch {
          counts[col] = 0;
        }
      }),
    );
    setStats(counts);
    setLoading(false);
  }, []);

  const { verificationResults, verifying, runVerification } =
    useDatabaseVerification();
  const {
    cleanupLoading,
    cleanupResults,
    dtrMonths,
    setDtrMonths,
    softDeleteDays,
    setSoftDeleteDays,
    archiveYears,
    setArchiveYears,
    runCleanup,
  } = useDatabaseCleanup(fetchStats);

  const fetchBackups = useCallback(async () => {
    try {
      const snap = await getDocs(
        query(collection(db, "backups"), orderBy("timestamp", "desc")),
      );
      setBackups(
        snap.docs.map((d) => ({
          id: d.id,
          ...d.data(),
          timestamp: d.data().timestamp?.toDate(),
        })) as never[],
      );
    } catch {
      /* empty - backup list may not exist */
    }
  }, []);

  useEffect(() => {
    fetchStats();
    fetchBackups();
  }, [fetchStats, fetchBackups]);

  const exportCollection = async (collectionName: string) => {
    setExportLoading(collectionName);
    try {
      const snap = await getDocs(collection(db, collectionName));
      const data = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      const json = JSON.stringify(data, null, 2);
      const blob = new Blob([json], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${collectionName}_${new Date().toISOString().split("T")[0]}.json`;
      a.click();
      URL.revokeObjectURL(url);
      addToast({ type: "success", title: `Exported ${collectionName}` });
    } catch (e) {
      addToast({ type: "error", title: `Export failed: ${e}` });
    }
    setExportLoading("");
  };

  const exportAllData = async () => {
    setExportLoading("all");
    try {
      const allData: Record<string, unknown[]> = {};
      await Promise.all(
        COLLECTIONS.map(async (col) => {
          const snap = await getDocs(collection(db, col));
          allData[col] = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        }),
      );
      const json = JSON.stringify(allData, null, 2);
      const blob = new Blob([json], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `full_backup_${new Date().toISOString().split("T")[0]}.json`;
      a.click();
      URL.revokeObjectURL(url);
      addToast({ type: "success", title: "Full export complete" });
    } catch (e) {
      addToast({ type: "error", title: `Export failed: ${e}` });
    }
    setExportLoading("");
  };

  const createBackup = async () => {
    setBackupLoading(true);
    try {
      const allData: Record<string, unknown[]> = {};
      let totalDocs = 0;
      await Promise.all(
        COLLECTIONS.map(async (col) => {
          const snap = await getDocs(collection(db, col));
          allData[col] = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
          totalDocs += snap.size;
        }),
      );
      const json = JSON.stringify(allData);
      const size = new Blob([json]).size;
      await addDoc(collection(db, "backups"), {
        timestamp: new Date(),
        collections: COLLECTIONS,
        totalDocuments: totalDocs,
        size,
        status: "completed",
      });
      await exportAllData();
      fetchBackups();
      addToast({ type: "success", title: "Backup created" });
    } catch (e) {
      addToast({ type: "error", title: `Backup failed: ${e}` });
    }
    setBackupLoading(false);
  };

  const totalDocuments = Object.values(stats).reduce((a, b) => a + b, 0);

  if (!canView("system", "database"))
    return <div className="text-center py-12 text-gray-500">Access denied</div>;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-gray-900">
          Database Management
        </h1>
        <div className="flex gap-2">
          <Button
            variant="secondary"
            onClick={exportAllData}
            disabled={!!exportLoading}
          >
            <Download className="w-4 h-4 mr-2" />
            {exportLoading === "all" ? "Exporting..." : "Export All Data"}
          </Button>
          {canAdd("system", "database") && (
            <Button onClick={createBackup} disabled={backupLoading}>
              <Save className="w-4 h-4 mr-2" />
              {backupLoading ? "Creating Backup..." : "Create Backup"}
            </Button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card>
          <CardContent className="pt-6">
            <div className="text-2xl font-bold text-gray-900">
              {COLLECTIONS.length}
            </div>
            <div className="text-sm text-gray-500">Collections</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="text-2xl font-bold text-gray-900">
              {loading ? "..." : totalDocuments}
            </div>
            <div className="text-sm text-gray-500">Total Documents</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="text-2xl font-bold text-gray-900">
              {backups.length}
            </div>
            <div className="text-sm text-gray-500">Backups Created</div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Export Collection</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex gap-2">
            <select
              className="flex-1 px-3 py-2 border border-gray-300 rounded-md text-sm"
              value={selectedCollection}
              onChange={(e) => setSelectedCollection(e.target.value)}
            >
              <option value="">Select a collection...</option>
              {COLLECTIONS.map((c) => (
                <option key={c} value={c}>
                  {c} ({stats[c] || 0})
                </option>
              ))}
            </select>
            <Button
              variant="secondary"
              disabled={!selectedCollection || !!exportLoading}
              onClick={() =>
                selectedCollection && exportCollection(selectedCollection)
              }
            >
              <Download className="w-4 h-4 mr-2" />
              {exportLoading ? "Exporting..." : "Export"}
            </Button>
          </div>
        </CardContent>
      </Card>

      <CollectionStatsTable
        stats={stats}
        loading={loading}
        exportLoading={exportLoading}
        exportCollection={exportCollection}
      />

      {canView("system", "database") && (
        <BackupHistoryTable backups={backups} />
      )}

      <VerificationResultsTable
        results={verificationResults}
        verifying={verifying}
        onRunVerification={runVerification}
      />

      <DataCleanupSection
        dtrMonths={dtrMonths}
        onDtrMonthsChange={setDtrMonths}
        softDeleteDays={softDeleteDays}
        onSoftDeleteDaysChange={setSoftDeleteDays}
        archiveYears={archiveYears}
        onArchiveYearsChange={setArchiveYears}
        runCleanup={runCleanup}
        cleanupLoading={cleanupLoading}
        cleanupResults={cleanupResults}
      />
    </div>
  );
}
