import { getFirestore, Timestamp } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { buildReportFile, type ExportFormat } from "./export";
import { generateReportData, type ReportFilters } from "./reportData";
import { calculateNextRun, type ScheduleSpec } from "./schedule";

export interface ScheduledReport extends ScheduleSpec {
  id: string;
  name: string;
  reportType: string;
  recipients: string[];
  deliveryMethod: "email" | "dashboard" | "both";
  format: ExportFormat | "pdf";
  filters?: ReportFilters;
  fields?: string[];
  isActive: boolean;
}

const safeName = (name: string): string =>
  name.replace(/[^a-z0-9._-]+/gi, "_") || "report";

const toDate = (value: unknown): Date | undefined => {
  if (value instanceof Date) return value;
  if (value instanceof Timestamp) return value.toDate();
  if (
    value &&
    typeof value === "object" &&
    "toDate" in value &&
    typeof (value as { toDate: unknown }).toDate === "function"
  ) {
    return (value as { toDate: () => Date }).toDate();
  }
  return undefined;
};

const uploadReport = async (
  scheduleId: string,
  report: ScheduledReport,
  buffer: Buffer,
  contentType: string,
  extension: ExportFormat,
): Promise<string> => {
  const path = `reports/${scheduleId}/${Date.now()}-${safeName(report.name)}.${extension}`;
  const bucket = getStorage().bucket();
  const file = bucket.file(path);
  await file.save(buffer, { contentType, resumable: false });

  try {
    const [url] = await file.getSignedUrl({
      action: "read",
      expires: Date.now() + 7 * 24 * 60 * 60 * 1000,
    });
    return url;
  } catch {
    // Signing requires signBlob permission; fall back to the public-style URL.
    return `https://storage.googleapis.com/${bucket.name}/${path}`;
  }
};

const sendReportEmail = async (
  report: ScheduledReport,
  downloadUrl: string,
): Promise<number> => {
  const apiUrl = process.env.EMAIL_API_URL;
  if (!apiUrl) {
    console.warn(
      `EMAIL_API_URL is not configured; skipping delivery for "${report.name}"`,
    );
    return 0;
  }

  let notified = 0;
  for (const recipient of report.recipients) {
    const response = await fetch(apiUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        to: recipient,
        subject: `Scheduled Report: ${report.name}`,
        htmlBody: `<p>Your scheduled report <strong>${report.name}</strong> is ready.</p><p><a href="${downloadUrl}">Download report</a></p>`,
        textBody: `Your scheduled report "${report.name}" is ready: ${downloadUrl}`,
      }),
    });
    if (!response.ok) {
      throw new Error(
        `Email delivery failed (${response.status}) for ${recipient}`,
      );
    }
    notified += 1;
  }
  return notified;
};

/**
 * Process all scheduled reports whose nextRun is due. Intended to run from a
 * Cloud Scheduler trigger (`processScheduledReports`).
 */
export async function runDueReports(now: Date = new Date()): Promise<number> {
  const db = getFirestore();
  const due = await db
    .collection("scheduled_reports")
    .where("isActive", "==", true)
    .where("nextRun", "<=", Timestamp.fromDate(now))
    .get();

  for (const doc of due.docs) {
    const report = { id: doc.id, ...doc.data() } as ScheduledReport;
    const nextRun = calculateNextRun(report, now);

    try {
      if (report.format === "pdf") {
        throw new Error("PDF report export is not implemented");
      }

      const rows = await generateReportData(
        report.reportType,
        report.filters ?? {},
        report.fields,
      );
      const file = await buildReportFile(rows, report.format);
      const downloadUrl = await uploadReport(
        report.id,
        report,
        file.buffer,
        file.contentType,
        file.extension,
      );

      let recipientsNotified = 0;
      if (
        report.deliveryMethod === "email" ||
        report.deliveryMethod === "both"
      ) {
        recipientsNotified = await sendReportEmail(report, downloadUrl);
      }

      await db.collection("report_runs").add({
        scheduleId: report.id,
        runAt: Timestamp.fromDate(now),
        status: "success",
        downloadUrl,
        recipientsNotified,
        createdAt: Timestamp.fromDate(now),
      });
    } catch (error) {
      await db.collection("report_runs").add({
        scheduleId: report.id,
        runAt: Timestamp.fromDate(now),
        status: "failed",
        errorMessage: error instanceof Error ? error.message : String(error),
        recipientsNotified: 0,
        createdAt: Timestamp.fromDate(now),
      });
    } finally {
      await doc.ref.update({
        lastRun: Timestamp.fromDate(now),
        nextRun: Timestamp.fromDate(nextRun),
      });
    }
  }

  return due.size;
}

export { toDate };
