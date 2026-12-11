import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import {
  addDoc,
  collection,
  doc,
  getDocs,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import { db } from "@/config/firebase";
import { useAuth } from "@/hooks/useAuth";
import { usePermissions } from "@/hooks/usePermissions";
import { useToast } from "@/hooks/useToast";
import { useTableSort } from "@/hooks/useTableSort";
import type { Employee, EmployeeGroup } from "@/types";
import type { NameRecord } from "@/pages/lists/NamesListPage/NamesListPage.types";

export const EMPLOYEE_FORM_EMPTY = {
  employeeCode: "",
  nameId: "",
  groupId: "",
  positionId: "",
  areaId: "",
  statusId: "",
  hireDate: "",
};

export type EmployeeFormData = typeof EMPLOYEE_FORM_EMPTY;

export function useEmployeesPage() {
  const { currentCompanyId } = useAuth();
  const { canView, canAdd, canEdit, canDelete } = usePermissions();
  const navigate = useNavigate();
  const { addToast } = useToast();

  const [employees, setEmployees] = useState<(Employee & { name?: string })[]>(
    [],
  );
  const [groups, setGroups] = useState<EmployeeGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formData, setFormData] =
    useState<EmployeeFormData>(EMPLOYEE_FORM_EMPTY);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<
    "all" | "active" | "inactive"
  >("all");
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 25;
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [showBulkStatus, setShowBulkStatus] = useState(false);
  const [bulkStatusLoading, setBulkStatusLoading] = useState(false);
  const [bulkStatusValue, setBulkStatusValue] = useState<
    "active" | "inactive" | "terminated"
  >("active");
  const [names, setNames] = useState<NameRecord[]>([]);
  const [nameSearchQuery, setNameSearchQuery] = useState("");
  const [showNameDropdown, setShowNameDropdown] = useState(false);
  const [selectedName, setSelectedName] = useState<NameRecord | null>(null);
  const nameDropdownRef = useRef<HTMLDivElement>(null);

  const fetchGroups = useCallback(async () => {
    const snap = await getDocs(query(collection(db, "groups")));
    setGroups(
      snap.docs.map((d) => ({ id: d.id, ...d.data() })) as EmployeeGroup[],
    );
  }, []);

  const fetchNames = useCallback(async () => {
    const snap = await getDocs(collection(db, "names"));
    setNames(snap.docs.map((d) => ({ id: d.id, ...d.data() })) as NameRecord[]);
  }, []);

  const fetchEmployees = useCallback(async () => {
    if (!currentCompanyId) return;
    setLoading(true);
    const snap = await getDocs(
      query(
        collection(db, "employees"),
        where("companyId", "==", currentCompanyId),
      ),
    );

    const all = snap.docs.map((d) => ({
      id: d.id,
      ...d.data(),
    })) as (Employee & { name?: string; deletedAt?: unknown })[];
    setEmployees(all.filter((e) => !e.deletedAt));
    setLoading(false);
  }, [currentCompanyId]);

  useEffect(() => {
    if (currentCompanyId) {
      fetchEmployees();
      fetchGroups();
      fetchNames();
    }
  }, [currentCompanyId, fetchEmployees, fetchGroups, fetchNames]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        nameDropdownRef.current &&
        !nameDropdownRef.current.contains(event.target as Node)
      ) {
        setShowNameDropdown(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!currentCompanyId) return;

    const data = {
      ...formData,
      companyId: currentCompanyId,
      isActive: true,
      updatedAt: new Date(),
    };

    if (editingId) {
      await updateDoc(doc(db, "employees", editingId), data);
      addToast({
        type: "success",
        title: "Employee updated",
        message: `${formData.employeeCode} has been updated`,
      });
    } else {
      await addDoc(collection(db, "employees"), {
        ...data,
        createdAt: new Date(),
      });
      addToast({
        type: "success",
        title: "Employee created",
        message: `${formData.employeeCode} has been added`,
      });
    }

    setShowForm(false);
    setEditingId(null);
    setFormData(EMPLOYEE_FORM_EMPTY);
    fetchEmployees();
  };

  const handleEdit = (employee: Employee) => {
    setEditingId(employee.id);
    setFormData({
      employeeCode: employee.employeeCode,
      nameId: employee.nameId,
      groupId: employee.groupId || "",
      positionId: employee.positionId || "",
      areaId: employee.areaId || "",
      statusId: employee.statusId || "",
      hireDate: employee.hireDate
        ? new Date(employee.hireDate).toISOString().split("T")[0] || ""
        : "",
    });
    const nameRecord = names.find((n) => n.id === employee.nameId);
    setSelectedName(nameRecord || null);
    setNameSearchQuery("");
    setShowForm(true);
  };

  const handleDelete = async (id: string, code: string) => {
    await updateDoc(doc(db, "employees", id), {
      deletedAt: serverTimestamp(),
      isActive: false,
      updatedAt: new Date(),
    });
    addToast({
      type: "success",
      title: "Employee archived",
      message: `${code} has been moved to trash`,
    });
    fetchEmployees();
  };

  const handleToggleStatus = async (employee: Employee) => {
    const newStatus = !employee.isActive;
    await updateDoc(doc(db, "employees", employee.id), {
      isActive: newStatus,
      updatedAt: new Date(),
    });
    addToast({
      type: "info",
      title: "Status updated",
      message: `${employee.employeeCode} is now ${newStatus ? "active" : "inactive"}`,
    });
    fetchEmployees();
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const clearSelection = () => setSelectedIds(new Set());

  const handleBulkStatusUpdate = async () => {
    setBulkStatusLoading(true);
    try {
      const batch = writeBatch(db);
      selectedIds.forEach((id) => {
        batch.update(doc(db, "employees", id), {
          isActive: bulkStatusValue === "active",
          updatedAt: new Date(),
        });
      });
      await batch.commit();
      addToast({
        type: "success",
        title: `Updated ${selectedIds.size} employee(s) to ${bulkStatusValue}`,
      });
      setShowBulkStatus(false);
      clearSelection();
      fetchEmployees();
    } catch {
      addToast({ type: "error", title: "Bulk status update failed" });
    }
    setBulkStatusLoading(false);
  };

  const handleBulkDelete = async () => {
    try {
      const batch = writeBatch(db);
      selectedIds.forEach((id) =>
        batch.update(doc(db, "employees", id), {
          deletedAt: serverTimestamp(),
          isActive: false,
          updatedAt: new Date(),
        }),
      );
      await batch.commit();
      addToast({
        type: "success",
        title: `Archived ${selectedIds.size} employee(s)`,
      });
      clearSelection();
      fetchEmployees();
    } catch {
      addToast({ type: "error", title: "Bulk archive failed" });
    }
  };

  const filteredEmployees = useMemo(() => {
    return employees.filter((emp) => {
      const matchesSearch =
        searchQuery === "" ||
        emp.employeeCode.toLowerCase().includes(searchQuery.toLowerCase()) ||
        emp.name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        emp.nameId?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        groups
          .find((g) => g.id === emp.groupId)
          ?.name.toLowerCase()
          .includes(searchQuery.toLowerCase());

      const matchesStatus =
        statusFilter === "all" ||
        (statusFilter === "active" && emp.isActive) ||
        (statusFilter === "inactive" && !emp.isActive);

      return matchesSearch && matchesStatus;
    });
  }, [employees, searchQuery, statusFilter, groups]);

  const filteredNames = useMemo(() => {
    if (nameSearchQuery === "") return names.slice(0, 20);
    const q = nameSearchQuery.toLowerCase();
    return names
      .filter(
        (n) =>
          n.firstName.toLowerCase().includes(q) ||
          n.lastName.toLowerCase().includes(q) ||
          (n.middleName || "").toLowerCase().includes(q),
      )
      .slice(0, 20);
  }, [names, nameSearchQuery]);

  const handleSelectName = (name: NameRecord) => {
    setSelectedName(name);
    setFormData({ ...formData, nameId: name.id });
    setNameSearchQuery("");
    setShowNameDropdown(false);
  };

  const handleClearName = () => {
    setSelectedName(null);
    setFormData({ ...formData, nameId: "" });
  };

  const {
    items: sortedEmployees,
    handleSort,
    sortConfig,
  } = useTableSort(
    filteredEmployees.map((emp) => ({
      ...emp,
      sortName: emp.name || emp.nameId || "",
    })),
    "employeeCode",
  );

  const totalPages = Math.ceil(sortedEmployees.length / itemsPerPage);
  const paginatedEmployees = sortedEmployees.slice(
    (currentPage - 1) * itemsPerPage,
    currentPage * itemsPerPage,
  );

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, statusFilter]);

  const toggleSelectAll = () => {
    setSelectedIds((prev) =>
      prev.size === sortedEmployees.length
        ? new Set()
        : new Set(sortedEmployees.map((e) => e.id)),
    );
  };

  return {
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
    selectedCount: selectedIds.size,
  };
}
