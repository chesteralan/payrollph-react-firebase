import ExcelJS from "exceljs";

export type ExportFormat = "xlsx" | "csv";

export interface ReportFile {
  buffer: Buffer;
  contentType: string;
  extension: ExportFormat;
}

const XLSX_CONTENT_TYPE =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/** Build an XLSX or CSV file from report rows, server-side. */
export async function buildReportFile(
  rows: Record<string, unknown>[],
  format: ExportFormat,
): Promise<ReportFile> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Report");

  if (rows.length > 0 && rows[0]) {
    const headers = Object.keys(rows[0]);
    sheet.addRow(headers);
    for (const row of rows) {
      sheet.addRow(headers.map((header) => row[header]));
    }
    sheet.columns.forEach((column) => {
      column.width = Math.max(
        ...(column.values?.map((value) => String(value ?? "").length) ?? [10]),
      );
    });
  }

  if (format === "csv") {
    const buffer = await workbook.csv.writeBuffer();
    return {
      buffer: Buffer.from(buffer),
      contentType: "text/csv",
      extension: "csv",
    };
  }

  const buffer = await workbook.xlsx.writeBuffer();
  return {
    buffer: Buffer.from(buffer),
    contentType: XLSX_CONTENT_TYPE,
    extension: "xlsx",
  };
}
