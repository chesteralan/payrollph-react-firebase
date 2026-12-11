import { describe, it, expect } from "vitest";
import { addMockDocs } from "@/__mocks__/firebase";
import { generateReportData } from "./reportGenerator";

describe("generateReportData", () => {
  it("rejects company-scoped reports without a companyId", async () => {
    await expect(generateReportData("payroll_summary", {})).rejects.toThrow(
      /companyId/,
    );
  });

  it("throws a clear error for unsupported report types", async () => {
    await expect(
      generateReportData("custom", { companyId: "c1" }),
    ).rejects.toThrow(/Unsupported report type/);
  });

  it("builds a payroll summary from payroll and payroll_employees", async () => {
    addMockDocs("payroll", [
      {
        id: "p1",
        companyId: "c1",
        name: "First half",
        month: 6,
        year: 2026,
        status: "locked",
      },
      {
        id: "p2",
        companyId: "c2",
        name: "Other company",
        month: 6,
        year: 2026,
        status: "draft",
      },
    ]);
    addMockDocs("payroll_employees", [
      { id: "e1", payrollId: "p1", grossPay: 1000, netPay: 800 },
      { id: "e2", payrollId: "p1", grossPay: 500, netPay: 400 },
      { id: "e3", payrollId: "p2", grossPay: 9999, netPay: 9999 },
    ]);

    const rows = await generateReportData("payroll_summary", {
      companyId: "c1",
    });

    expect(rows).toEqual([
      {
        payrollId: "p1",
        name: "First half",
        period: "6/2026",
        status: "locked",
        employeeCount: 2,
        totalGrossPay: 1500,
        totalNetPay: 1200,
      },
    ]);
  });

  it("builds an employee report with names joined", async () => {
    addMockDocs("employees", [
      {
        id: "emp1",
        companyId: "c1",
        nameId: "n1",
        isActive: true,
        groupId: "g1",
        positionId: "pos1",
        areaId: "a1",
        statusId: "s1",
      },
      { id: "emp2", companyId: "c2", nameId: "n2", isActive: true },
    ]);
    addMockDocs("names", [
      { id: "n1", firstName: "Ana", middleName: "B", lastName: "Cruz" },
      { id: "n2", firstName: "Other", lastName: "Person" },
    ]);

    const rows = await generateReportData("employee_report", {
      companyId: "c1",
    });

    expect(rows).toEqual([
      {
        employeeId: "emp1",
        name: "Ana B Cruz",
        isActive: true,
        groupId: "g1",
        positionId: "pos1",
        areaId: "a1",
        statusId: "s1",
      },
    ]);
  });

  it("builds an earnings breakdown scoped to the company's payrolls", async () => {
    addMockDocs("payroll", [
      { id: "p1", companyId: "c1", name: "P1", month: 1, year: 2026 },
      { id: "p2", companyId: "c2", name: "P2", month: 1, year: 2026 },
    ]);
    addMockDocs("payroll_earnings", [
      { id: "e1", payrollId: "p1", nameId: "n1", earningId: "ot", amount: 50 },
      { id: "e2", payrollId: "p2", nameId: "n2", earningId: "ot", amount: 99 },
    ]);

    const rows = await generateReportData("earnings_breakdown", {
      companyId: "c1",
    });

    expect(rows).toEqual([
      { payrollId: "p1", nameId: "n1", earningId: "ot", amount: 50 },
    ]);
  });

  it("builds a benefits report scoped to the company's payrolls", async () => {
    addMockDocs("payroll", [
      { id: "p1", companyId: "c1", name: "P1", month: 1, year: 2026 },
    ]);
    addMockDocs("payroll_benefits", [
      {
        id: "b1",
        payrollId: "p1",
        nameId: "n1",
        benefitId: "sss",
        employeeShare: 10,
        employerShare: 20,
      },
    ]);

    const rows = await generateReportData("benefits", { companyId: "c1" });

    expect(rows).toEqual([
      {
        payrollId: "p1",
        nameId: "n1",
        benefitId: "sss",
        employeeShare: 10,
        employerShare: 20,
      },
    ]);
  });

  it("builds an attendance report for the company's employees", async () => {
    addMockDocs("employees", [
      { id: "emp1", companyId: "c1", nameId: "n1", isActive: true },
      { id: "emp2", companyId: "c2", nameId: "n2", isActive: true },
    ]);
    addMockDocs("dtr", [
      {
        id: "d1",
        employeeId: "emp1",
        date: "2026-06-01",
        hoursWorked: 8,
        overtimeHours: 0,
        lateHours: 1,
        absenceType: "late",
      },
      {
        id: "d2",
        employeeId: "emp2",
        date: "2026-06-01",
        hoursWorked: 8,
      },
    ]);

    const rows = await generateReportData("attendance", {
      companyId: "c1",
    });

    expect(rows).toEqual([
      {
        employeeId: "emp1",
        date: "2026-06-01",
        hoursWorked: 8,
        overtimeHours: 0,
        lateHours: 1,
        absenceType: "late",
        absenceReason: undefined,
      },
    ]);
  });

  it("projects only the requested fields", async () => {
    addMockDocs("payroll", [
      { id: "p1", companyId: "c1", name: "P1", month: 1, year: 2026 },
    ]);
    addMockDocs("payroll_employees", [
      { id: "e1", payrollId: "p1", grossPay: 100, netPay: 80 },
    ]);

    const rows = await generateReportData(
      "payroll_summary",
      { companyId: "c1" },
      ["name", "totalNetPay"],
    );

    expect(rows).toEqual([{ name: "P1", totalNetPay: 80 }]);
  });

  it("returns no rows when the company has no data", async () => {
    addMockDocs("payroll", []);
    const rows = await generateReportData("payroll_summary", {
      companyId: "c1",
    });
    expect(rows).toEqual([]);
  });
});
