import {
  CheckSquare,
  ChevronDown,
  ChevronsUpDown,
  ChevronUp,
  Plus,
  Search,
  Square,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Sheet } from "@/components/ui/Sheet";
import { SearchBar } from "@/components/ui/SearchBar";
import { Pagination } from "@/components/ui/Pagination";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { TableSkeleton } from "@/components/ui/Skeleton";
import { EmployeeRow } from "./EmployeeRow";
import { EMPLOYEE_FORM_EMPTY, useEmployeesPage } from "./useEmployeesPage";

export function EmployeesPage() {
  const {
    canView,
    canAdd,
    canEdit,
    canDelete,
    navigate,
    loading,
    showForm,
    setShowForm,
    editingId,
    setEditingId,
    formData,
    setFormData,
    searchQuery,
    setSearchQuery,
    statusFilter,
    setStatusFilter,
    currentPage,
    setCurrentPage,
    itemsPerPage,
    selectedIds,
    showBulkStatus,
    setShowBulkStatus,
    bulkStatusLoading,
    bulkStatusValue,
    setBulkStatusValue,
    nameSearchQuery,
    setNameSearchQuery,
    showNameDropdown,
    setShowNameDropdown,
    selectedName,
    nameDropdownRef,
    handleSubmit,
    handleEdit,
    handleDelete,
    handleToggleStatus,
    toggleSelect,
    toggleSelectAll,
    clearSelection,
    handleBulkStatusUpdate,
    handleBulkDelete,
    filteredNames,
    handleSelectName,
    handleClearName,
    sortedEmployees,
    handleSort,
    sortConfig,
    totalPages,
    paginatedEmployees,
    selectedCount,
  } = useEmployeesPage();

  if (!canView("employees", "employees")) {
    return <div className="text-center py-12 text-gray-500">Access denied</div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-gray-900">Employees</h1>
        {canAdd("employees", "employees") && (
          <Button
            onClick={() => {
              setEditingId(null);
              setFormData(EMPLOYEE_FORM_EMPTY);
              setNameSearchQuery("");
              setShowForm(true);
            }}
          >
            <Plus className="w-4 h-4 mr-2" />
            Add Employee
          </Button>
        )}
      </div>

      {selectedCount > 0 && (
        <div className="flex items-center justify-between bg-blue-50 border border-blue-200 rounded-lg px-4 py-3">
          <span className="text-sm text-blue-800">
            {selectedCount} employee{selectedCount !== 1 ? "s" : ""} selected
          </span>
          <div className="flex gap-2">
            {canEdit("employees", "employees") && (
              <Button size="sm" onClick={() => setShowBulkStatus(true)}>
                Change Status
              </Button>
            )}
            {canDelete("employees", "employees") && (
              <ConfirmDialog
                title="Bulk Archive"
                message={`Archive ${selectedCount} selected employee${selectedCount !== 1 ? "s" : ""}? They can be restored from Trash.`}
                confirmText="Archive All"
                variant="warning"
                onConfirm={handleBulkDelete}
              >
                {(open) => (
                  <Button size="sm" variant="danger" onClick={open}>
                    Archive
                  </Button>
                )}
              </ConfirmDialog>
            )}
            <Button size="sm" variant="ghost" onClick={clearSelection}>
              Clear Selection
            </Button>
          </div>
        </div>
      )}

      <Sheet
        isOpen={showForm}
        onClose={() => {
          setShowForm(false);
          setEditingId(null);
        }}
        title={editingId ? "Edit Employee" : "Add Employee"}
        footer={
          <div className="flex gap-2">
            <Button type="submit" form="employee-form">
              {editingId ? "Update" : "Create"}
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setShowForm(false);
                setEditingId(null);
              }}
            >
              Cancel
            </Button>
          </div>
        }
      >
        <form id="employee-form" onSubmit={handleSubmit} className="space-y-4">
          <Input
            id="employeeCode"
            label="Employee Code"
            value={formData.employeeCode}
            onChange={(e) =>
              setFormData({ ...formData, employeeCode: e.target.value })
            }
            required
          />
          <div ref={nameDropdownRef} className="relative">
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Name <span className="text-red-500">*</span>
            </label>
            {selectedName ? (
              <div className="flex items-center gap-2 px-3 py-2 border border-gray-300 rounded-md bg-gray-50">
                <span className="flex-1 text-sm">
                  {selectedName.firstName} {selectedName.middleName || ""}{" "}
                  {selectedName.lastName}
                  {selectedName.suffix ? `, ${selectedName.suffix}` : ""}
                </span>
                <button
                  type="button"
                  onClick={handleClearName}
                  className="text-gray-400 hover:text-gray-600"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <div className="relative">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-gray-400" />
                <input
                  type="text"
                  placeholder="Search names..."
                  value={nameSearchQuery}
                  onChange={(e) => {
                    setNameSearchQuery(e.target.value);
                    setShowNameDropdown(true);
                  }}
                  onFocus={() => setShowNameDropdown(true)}
                  className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                  required
                />
              </div>
            )}
            {showNameDropdown && !selectedName && (
              <div className="absolute z-10 w-full mt-1 bg-white border border-gray-200 rounded-md shadow-lg max-h-60 overflow-auto">
                {filteredNames.length === 0 ? (
                  <div className="px-4 py-3 text-sm text-gray-500">
                    No names found
                  </div>
                ) : (
                  filteredNames.map((name) => (
                    <button
                      key={name.id}
                      type="button"
                      onClick={() => handleSelectName(name)}
                      className="w-full px-4 py-2 text-left text-sm hover:bg-gray-100 focus:bg-gray-100 focus:outline-none"
                    >
                      {name.firstName} {name.middleName || ""} {name.lastName}
                      {name.suffix ? `, ${name.suffix}` : ""}
                    </button>
                  ))
                )}
              </div>
            )}
            <input type="hidden" name="nameId" value={formData.nameId} />
          </div>
          <Input
            id="hireDate"
            label="Hire Date"
            type="date"
            value={formData.hireDate}
            onChange={(e) =>
              setFormData({ ...formData, hireDate: e.target.value })
            }
          />
        </form>
      </Sheet>

      <Sheet
        isOpen={showBulkStatus}
        onClose={() => setShowBulkStatus(false)}
        title={`Change Status for ${selectedCount} Employee${selectedCount !== 1 ? "s" : ""}`}
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setShowBulkStatus(false)}>
              Cancel
            </Button>
            <Button
              onClick={handleBulkStatusUpdate}
              disabled={bulkStatusLoading}
            >
              {bulkStatusLoading ? "Updating..." : "Apply Changes"}
            </Button>
          </div>
        }
      >
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            New Status
          </label>
          <select
            value={bulkStatusValue}
            onChange={(e) =>
              setBulkStatusValue(
                e.target.value as "active" | "inactive" | "terminated",
              )
            }
            className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
          >
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
            <option value="terminated">Terminated</option>
          </select>
        </div>
      </Sheet>

      <Card>
        <CardHeader className="py-3">
          <div className="flex items-center gap-4">
            <SearchBar
              value={searchQuery}
              onChange={setSearchQuery}
              placeholder="Search employees by name, code, or group..."
            />
            <select
              className="px-3 py-2 border border-gray-300 rounded-md text-sm"
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as "all" | "active" | "inactive")
              }
            >
              <option value="all">All Status</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
            <span className="text-sm text-gray-500 ml-auto">
              {sortedEmployees.length} employee
              {sortedEmployees.length !== 1 ? "s" : ""}
            </span>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0">
            <table className="w-full">
              <thead className="bg-gray-50 border-b border-gray-200">
                <tr>
                  <th className="px-4 py-3">
                    <button
                      onClick={toggleSelectAll}
                      className="text-gray-500 hover:text-gray-700"
                    >
                      {selectedIds.size === sortedEmployees.length &&
                      sortedEmployees.length > 0 ? (
                        <CheckSquare className="w-4 h-4" />
                      ) : (
                        <Square className="w-4 h-4" />
                      )}
                    </button>
                  </th>
                  <th
                    className="text-left px-6 py-3 text-xs font-medium text-gray-500 uppercase cursor-pointer hover:text-gray-700 select-none"
                    onClick={() => handleSort("employeeCode")}
                  >
                    <div className="flex items-center gap-1">
                      Code
                      {sortConfig?.key === "employeeCode" ? (
                        sortConfig.direction === "asc" ? (
                          <ChevronUp className="w-3 h-3" />
                        ) : (
                          <ChevronDown className="w-3 h-3" />
                        )
                      ) : (
                        <ChevronsUpDown className="w-3 h-3 opacity-30" />
                      )}
                    </div>
                  </th>
                  <th
                    className="text-left px-6 py-3 text-xs font-medium text-gray-500 uppercase cursor-pointer hover:text-gray-700 select-none"
                    onClick={() => handleSort("isActive")}
                  >
                    <div className="flex items-center gap-1">
                      Status
                      {sortConfig?.key === "isActive" ? (
                        sortConfig.direction === "asc" ? (
                          <ChevronUp className="w-3 h-3" />
                        ) : (
                          <ChevronDown className="w-3 h-3" />
                        )
                      ) : (
                        <ChevronsUpDown className="w-3 h-3 opacity-30" />
                      )}
                    </div>
                  </th>
                  <th
                    className="text-left px-6 py-3 text-xs font-medium text-gray-500 uppercase cursor-pointer hover:text-gray-700 select-none"
                    onClick={() => handleSort("hireDate")}
                  >
                    <div className="flex items-center gap-1">
                      Hire Date
                      {sortConfig?.key === "hireDate" ? (
                        sortConfig.direction === "asc" ? (
                          <ChevronUp className="w-3 h-3" />
                        ) : (
                          <ChevronDown className="w-3 h-3" />
                        )
                      ) : (
                        <ChevronsUpDown className="w-3 h-3 opacity-30" />
                      )}
                    </div>
                  </th>
                  <th className="text-right px-6 py-3 text-xs font-medium text-gray-500 uppercase">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {loading ? (
                  <tr>
                    <td colSpan={5} className="px-0 py-0">
                      <TableSkeleton rows={10} cols={5} />
                    </td>
                  </tr>
                ) : paginatedEmployees.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-6 py-4 text-center text-gray-500"
                    >
                      No employees found
                    </td>
                  </tr>
                ) : (
                  paginatedEmployees.map((emp) => (
                    <EmployeeRow
                      key={emp.id}
                      emp={emp}
                      isSelected={selectedIds.has(emp.id)}
                      onToggleSelect={toggleSelect}
                      onToggleStatus={handleToggleStatus}
                      onEdit={handleEdit}
                      onDelete={handleDelete}
                      onView={(id) => navigate(`/employees/${id}`)}
                      canEditEmployee={canEdit("employees", "employees")}
                      canDeleteEmployee={canDelete("employees", "employees")}
                    />
                  ))
                )}
              </tbody>
            </table>
          </div>
          {totalPages > 1 && (
            <Pagination
              currentPage={currentPage}
              totalPages={totalPages}
              onPageChange={setCurrentPage}
              totalItems={sortedEmployees.length}
              itemsPerPage={itemsPerPage}
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
}
