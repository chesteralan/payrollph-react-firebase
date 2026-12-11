import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { deleteApp, initializeApp, type App } from "firebase-admin/app";
import { getFirestore, Timestamp } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { runDueReports } from "../src/scheduledReports";

const HAS_EMULATOR = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
const describeIfEmulator = HAS_EMULATOR ? describe : describe.skip;

const PROJECT_ID = process.env.GCLOUD_PROJECT ?? "demo-payroll";
const BUCKET = `${PROJECT_ID}.appspot.com`;

let app: App | undefined;

beforeAll(async () => {
  if (!HAS_EMULATOR) return;
  app = initializeApp({ projectId: PROJECT_ID, storageBucket: BUCKET });
  try {
    await getStorage(app).bucket(BUCKET).create();
  } catch {
    // Bucket may already exist in the emulator.
  }
});

afterAll(async () => {
  if (app) await deleteApp(app);
});

describeIfEmulator("runDueReports", () => {
  it("processes a due schedule, uploads the file, logs a run, and advances nextRun", async () => {
    const db = getFirestore(app);
    const now = new Date("2026-06-01T08:00:00Z");

    await db.collection("payroll").doc("p1").set({
      companyId: "company1",
      name: "June payroll",
      month: 6,
      year: 2026,
      status: "locked",
    });
    await db.collection("payroll_employees").doc("pe1").set({
      payrollId: "p1",
      grossPay: 1000,
      netPay: 800,
    });
    await db.collection("scheduled_reports").doc("s1").set({
      name: "June payroll summary",
      reportType: "payroll_summary",
      frequency: "daily",
      time: "08:00",
      recipients: ["admin@example.com"],
      deliveryMethod: "dashboard",
      format: "csv",
      filters: { companyId: "company1" },
      isActive: true,
      nextRun: Timestamp.fromDate(new Date("2026-05-31T00:00:00Z")),
    });

    const processed = await runDueReports(now);
    expect(processed).toBe(1);

    const runs = await db
      .collection("report_runs")
      .where("scheduleId", "==", "s1")
      .get();
    expect(runs.size).toBe(1);
    const run = runs.docs[0]!.data();
    expect(run.status, String(run.errorMessage)).toBe("success");
    expect(String(run.downloadUrl)).toContain("reports/s1/");
    expect(run.recipientsNotified).toBe(0);

    const schedule = (await db.collection("scheduled_reports").doc("s1").get()).data();
    expect(schedule!.nextRun).toBeInstanceOf(Timestamp);
    expect((schedule!.nextRun as Timestamp).toDate().getTime()).toBeGreaterThan(
      now.getTime(),
    );
  });
});
