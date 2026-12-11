import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { Download, FileSpreadsheet } from "lucide-react";
import { useBenefitsUtilizationReport } from "./useBenefitsUtilizationReport";

export function BenefitsUtilizationReportPage() {
  const {
    canView,
    selectedMonth,
    setSelectedMonth,
    selectedYear,
    setSelectedYear,
    benefits,
    loading,
    hasGenerated,
    expandedBenefitId,
    toggleExpand,
    totalEE,
    totalER,
    totalCost,
    totalEmployees,
    handleExportXLS,
    handleExportCSV,
    formatCurrency,
    generateReport,
  } = useBenefitsUtilizationReport();

  if (!canView("reports", "payroll"))
    return <div className="text-center py-12 text-gray-500">Access denied</div>;

  const months = [
    { value: 0, label: "All Months" },
    ...Array.from({ length: 12 }, (_, i) => ({
      value: i + 1,
      label: new Date(0, i).toLocaleString("default", { month: "long" }),
    })),
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-gray-900">
          Benefits Utilization Report
        </h1>
        {hasGenerated && benefits.length > 0 && (
          <div className="flex gap-2">
            <Button variant="secondary" onClick={handleExportCSV}>
              <Download className="w-4 h-4 mr-2" />
              Export CSV
            </Button>
            <Button variant="secondary" onClick={() => handleExportXLS()}>
              <FileSpreadsheet className="w-4 h-4 mr-2" />
              Export XLS
            </Button>
          </div>
        )}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Report Parameters</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex items-end gap-4 flex-wrap">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Month
              </label>
              <select
                className="px-3 py-2 border border-gray-300 rounded-md text-sm"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(Number(e.target.value))}
              >
                {months.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Year
              </label>
              <select
                className="px-3 py-2 border border-gray-300 rounded-md text-sm"
                value={selectedYear}
                onChange={(e) => setSelectedYear(Number(e.target.value))}
              >
                {Array.from(
                  { length: 5 },
                  (_, i) => new Date().getFullYear() - 2 + i,
                ).map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>
            <Button onClick={generateReport} disabled={loading}>
              {loading ? "Generating..." : "Generate Report"}
            </Button>
          </div>
        </CardContent>
      </Card>

      {hasGenerated && (
        <>
          {benefits.length === 0 ? (
            <Card>
              <CardContent className="pt-6">
                <p className="text-center text-gray-500 py-8">
                  No benefit data found for the selected filters.
                </p>
              </CardContent>
            </Card>
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                <Card>
                  <CardContent className="pt-6">
                    <div className="text-sm text-gray-500">Total Benefits</div>
                    <div className="text-2xl font-bold">{benefits.length}</div>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="pt-6">
                    <div className="text-sm text-gray-500">Total Entries</div>
                    <div className="text-2xl font-bold">{totalEmployees}</div>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="pt-6">
                    <div className="text-sm text-gray-500">Total EE Share</div>
                    <div className="text-2xl font-bold">
                      {formatCurrency(totalEE)}
                    </div>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="pt-6">
                    <div className="text-sm text-gray-500">Total ER Share</div>
                    <div className="text-2xl font-bold">
                      {formatCurrency(totalER)}
                    </div>
                  </CardContent>
                </Card>
              </div>

              <Card>
                <CardHeader>
                  <CardTitle>Benefits Summary</CardTitle>
                </CardHeader>
                <CardContent className="p-0">
                  <div className="overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0">
                    <table className="w-full">
                      <thead className="bg-gray-50 border-b border-gray-200">
                        <tr>
                          <th className="text-left px-6 py-3 text-xs font-medium text-gray-500 uppercase">
                            Benefit
                          </th>
                          <th className="text-right px-6 py-3 text-xs font-medium text-gray-500 uppercase">
                            Employees
                          </th>
                          <th className="text-right px-6 py-3 text-xs font-medium text-gray-500 uppercase">
                            EE Share
                          </th>
                          <th className="text-right px-6 py-3 text-xs font-medium text-gray-500 uppercase">
                            ER Share
                          </th>
                          <th className="text-right px-6 py-3 text-xs font-medium text-gray-500 uppercase">
                            Total Cost
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-200">
                        {benefits.map((b) => (
                          <>
                            <tr
                              key={b.benefitId}
                              className="hover:bg-gray-50 cursor-pointer"
                              onClick={() => toggleExpand(b.benefitId)}
                            >
                              <td className="px-6 py-4 text-sm font-medium text-gray-900">
                                {b.benefitName}
                              </td>
                              <td className="px-6 py-4 text-sm text-right">
                                {b.employeeCount}
                              </td>
                              <td className="px-6 py-4 text-sm text-right">
                                {formatCurrency(b.totalEmployeeShare)}
                              </td>
                              <td className="px-6 py-4 text-sm text-right">
                                {formatCurrency(b.totalEmployerShare)}
                              </td>
                              <td className="px-6 py-4 text-sm text-right font-semibold">
                                {formatCurrency(b.totalCost)}
                              </td>
                            </tr>
                            {expandedBenefitId === b.benefitId && (
                              <tr>
                                <td
                                  colSpan={5}
                                  className="px-6 py-4 bg-gray-50"
                                >
                                  <div className="ml-4">
                                    <h4 className="text-sm font-semibold text-gray-700 mb-2">
                                      Employee Breakdown
                                    </h4>
                                    <table className="w-full">
                                      <thead>
                                        <tr className="text-xs text-gray-500 border-b">
                                          <th className="text-left pb-2">
                                            Employee
                                          </th>
                                          <th className="text-left pb-2">
                                            Group
                                          </th>
                                          <th className="text-left pb-2">
                                            Payroll
                                          </th>
                                          <th className="text-left pb-2">
                                            Period
                                          </th>
                                          <th className="text-right pb-2">
                                            EE Share
                                          </th>
                                          <th className="text-right pb-2">
                                            ER Share
                                          </th>
                                        </tr>
                                      </thead>
                                      <tbody>
                                        {b.employees.map((e, i) => (
                                          <tr
                                            key={i}
                                            className="border-b border-gray-100"
                                          >
                                            <td className="py-2 text-sm text-gray-700">
                                              {e.employeeName}
                                            </td>
                                            <td className="py-2 text-sm text-gray-500">
                                              {e.groupName}
                                            </td>
                                            <td className="py-2 text-sm text-gray-500">
                                              {e.payrollName}
                                            </td>
                                            <td className="py-2 text-sm text-gray-500">
                                              {e.period}
                                            </td>
                                            <td className="py-2 text-sm text-right">
                                              {formatCurrency(e.employeeShare)}
                                            </td>
                                            <td className="py-2 text-sm text-right">
                                              {formatCurrency(e.employerShare)}
                                            </td>
                                          </tr>
                                        ))}
                                      </tbody>
                                    </table>
                                  </div>
                                </td>
                              </tr>
                            )}
                          </>
                        ))}
                        <tr className="bg-gray-50 font-bold border-t-2 border-gray-300">
                          <td className="px-6 py-4">Total</td>
                          <td className="px-6 py-4 text-right">
                            {totalEmployees}
                          </td>
                          <td className="px-6 py-4 text-right">
                            {formatCurrency(totalEE)}
                          </td>
                          <td className="px-6 py-4 text-right">
                            {formatCurrency(totalER)}
                          </td>
                          <td className="px-6 py-4 text-right">
                            {formatCurrency(totalCost)}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>
            </>
          )}
        </>
      )}
    </div>
  );
}
