import React from "react";
import {
  CheckSquare,
  Edit,
  Eye,
  Square,
  Trash2,
  UserCheck,
  UserX,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import type { Employee } from "@/types";

interface EmployeeRowProps {
  emp: Employee & { name?: string };
  isSelected: boolean;
  onToggleSelect: (id: string) => void;
  onToggleStatus: (employee: Employee) => void;
  onEdit: (employee: Employee) => void;
  onDelete: (id: string, code: string) => void;
  onView: (id: string) => void;
  canEditEmployee: boolean;
  canDeleteEmployee: boolean;
}

export const EmployeeRow = React.memo(function EmployeeRow({
  emp,
  isSelected,
  onToggleSelect,
  onToggleStatus,
  onEdit,
  onDelete,
  onView,
  canEditEmployee,
  canDeleteEmployee,
}: EmployeeRowProps) {
  return (
    <tr className={isSelected ? "bg-blue-50" : "hover:bg-gray-50"}>
      <td className="px-4">
        <button
          onClick={() => onToggleSelect(emp.id)}
          className="text-gray-500 hover:text-gray-700"
        >
          {isSelected ? (
            <CheckSquare className="w-4 h-4 text-blue-600" />
          ) : (
            <Square className="w-4 h-4" />
          )}
        </button>
      </td>
      <td className="px-6 py-4">
        <div className="text-sm font-medium text-gray-900">
          {emp.employeeCode}
        </div>
        {emp.name && <div className="text-xs text-gray-500">{emp.name}</div>}
      </td>
      <td className="px-6 py-4">
        <button
          onClick={() => onToggleStatus(emp)}
          className={`inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded-full transition-colors ${
            emp.isActive
              ? "bg-green-100 text-green-800 hover:bg-green-200"
              : "bg-gray-100 text-gray-800 hover:bg-gray-200"
          }`}
        >
          {emp.isActive ? (
            <UserCheck className="w-3 h-3" />
          ) : (
            <UserX className="w-3 h-3" />
          )}
          {emp.isActive ? "Active" : "Inactive"}
        </button>
      </td>
      <td className="px-6 py-4 text-sm text-gray-500">
        {emp.hireDate ? new Date(emp.hireDate).toLocaleDateString() : "-"}
      </td>
      <td className="px-6 py-4 text-right">
        <div className="flex items-center justify-end gap-2">
          <Button variant="ghost" size="sm" onClick={() => onView(emp.id)}>
            <Eye className="w-4 h-4" />
          </Button>
          {canEditEmployee && (
            <Button variant="ghost" size="sm" onClick={() => onEdit(emp)}>
              <Edit className="w-4 h-4" />
            </Button>
          )}
          {canDeleteEmployee && (
            <ConfirmDialog
              title="Archive Employee"
              message={`Archive ${emp.employeeCode}? It can be restored from Trash.`}
              confirmText="Archive"
              variant="danger"
              onConfirm={() => onDelete(emp.id, emp.employeeCode)}
            >
              {(open) => (
                <Button variant="ghost" size="sm" onClick={open}>
                  <Trash2 className="w-4 h-4" />
                </Button>
              )}
            </ConfirmDialog>
          )}
        </div>
      </td>
    </tr>
  );
});
