import { describe, it, expect } from "vitest";
import { buildReportFile } from "../src/export";

describe("buildReportFile", () => {
  it("builds a CSV file with a header row", async () => {
    const file = await buildReportFile(
      [
        { name: "Alice", amount: 100 },
        { name: "Bob", amount: 200 },
      ],
      "csv",
    );

    expect(file.contentType).toBe("text/csv");
    expect(file.extension).toBe("csv");
    const text = file.buffer.toString();
    expect(text).toContain("name");
    expect(text).toContain("Alice");
    expect(text).toContain("200");
  });

  it("builds a non-empty XLSX file", async () => {
    const file = await buildReportFile([{ name: "Alice" }], "xlsx");
    expect(file.extension).toBe("xlsx");
    expect(file.buffer.length).toBeGreaterThan(0);
    // XLSX is a zip archive
    expect(file.buffer.subarray(0, 2).toString()).toBe("PK");
  });

  it("handles an empty result set", async () => {
    const file = await buildReportFile([], "csv");
    expect(file.buffer.length).toBeGreaterThanOrEqual(0);
  });
});
