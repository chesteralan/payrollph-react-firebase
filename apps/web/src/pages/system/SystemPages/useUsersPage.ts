import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import { db } from "@/config/firebase";
import { usePermissions } from "@/hooks/usePermissions";
import { useToast } from "@/hooks/useToast";
import { useTableSort } from "@/hooks/useTableSort";
import { useUserCsvImport } from "./useUserCsvImport";
import type {
  Company,
  Department,
  Section,
  UserAccount,
  UserCompany,
  UserRestriction,
} from "@/types";

interface UserWithRestrictions extends UserAccount {
  restrictions?: UserRestriction[];
  companyIds?: string[];
  role?: string;
}

export function useUsersPage() {
  const { canView, canAdd, canEdit, canDelete } = usePermissions();
  const { addToast } = useToast();
  const [users, setUsers] = useState<UserWithRestrictions[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formData, setFormData] = useState({
    username: "",
    email: "",
    displayName: "",
    password: "",
  });
  const [editingRestrictions, setEditingRestrictions] = useState<string | null>(
    null,
  );
  const [restrictions, setRestrictions] = useState<UserRestriction[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [userCompanies, setUserCompanies] = useState<UserCompany[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkLoading, setBulkLoading] = useState(false);
  const fetchUsers = async () => {
    setLoading(true);
    const [usersSnap, restrictionsSnap, companiesSnap, userCompaniesSnap] =
      await Promise.all([
        getDocs(collection(db, "user_accounts")),
        getDocs(collection(db, "user_restrictions")),
        getDocs(collection(db, "companies")),
        getDocs(collection(db, "user_companies")),
      ]);
    const usersList = usersSnap.docs.map((d) => ({
      id: d.id,
      ...d.data(),
    })) as UserAccount[];
    const restrictionsList = restrictionsSnap.docs.map((d) => ({
      id: d.id,
      ...d.data(),
    })) as UserRestriction[];
    const userCompaniesList = userCompaniesSnap.docs.map((d) => ({
      id: d.id,
      ...d.data(),
    })) as UserCompany[];
    setCompanies(
      companiesSnap.docs.map((d) => ({ id: d.id, ...d.data() })) as Company[],
    );
    setUserCompanies(userCompaniesList);
    const usersWithRestrictions = usersList.map((u) => ({
      ...u,
      restrictions: restrictionsList.filter((r) => r.userId === u.id),
      companyIds: userCompaniesList
        .filter((c) => c.userId === u.id)
        .map((c) => c.companyId),
    }));
    setUsers(usersWithRestrictions);
    setLoading(false);
  };

  const {
    showImport,
    setShowImport,
    csvPreview,
    csvFileName,
    importing,
    importStats,
    fileInputRef,
    handleFileSelect,
    handleImport,
    resetImport,
  } = useUserCsvImport(users, fetchUsers);

  useEffect(() => {
    fetchUsers();
  }, []);

  const filteredUsers = useMemo(() => {
    if (searchQuery === "") return users;
    const q = searchQuery.toLowerCase();
    return users.filter(
      (u) =>
        u.username.toLowerCase().includes(q) ||
        (u.displayName || "").toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.role || "").toLowerCase().includes(q),
    );
  }, [users, searchQuery]);

  const {
    items: sortedUsers,
    handleSort,
    sortConfig,
  } = useTableSort(filteredUsers, "username");

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const data = {
      username: formData.username,
      email: formData.email,
      displayName: formData.displayName,
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    if (editingId) {
      await updateDoc(doc(db, "user_accounts", editingId), data);
    } else {
      await addDoc(collection(db, "user_accounts"), data);
    }

    setShowForm(false);
    setEditingId(null);
    setFormData({ username: "", email: "", displayName: "", password: "" });
    fetchUsers();
  };

  const handleDelete = async (id: string) => {
    if (confirm("Delete this user?")) {
      await deleteDoc(doc(db, "user_accounts", id));
      fetchUsers();
    }
  };

  const handleToggleStatus = async (user: UserAccount) => {
    await updateDoc(doc(db, "user_accounts", user.id), {
      isActive: !user.isActive,
    });
    fetchUsers();
  };

  const toggleRestriction = async (
    userId: string,
    department: Department,
    section: Section,
    action: string,
  ) => {
    const existing = restrictions.find(
      (r) =>
        r.userId === userId &&
        r.department === department &&
        r.section === section,
    );
    const currentAction =
      action === "view"
        ? "canView"
        : action === "add"
          ? "canAdd"
          : action === "edit"
            ? "canEdit"
            : "canDelete";

    const values: Record<string, boolean> = {
      canView: existing?.canView ?? false,
      canAdd: existing?.canAdd ?? false,
      canEdit: existing?.canEdit ?? false,
      canDelete: existing?.canDelete ?? false,
    };
    values[currentAction] = !values[currentAction];

    // Deterministic ids keep setup, the UI, and the claim triggers consistent.
    await setDoc(
      doc(db, "user_restrictions", `${userId}_${department}_${section}`),
      { userId, department, section, ...values },
      { merge: true },
    );
    fetchUsers();
  };

  const toggleCompanyAssignment = async (userId: string, companyId: string) => {
    const existing = userCompanies.find(
      (c) => c.userId === userId && c.companyId === companyId,
    );
    if (existing) {
      await deleteDoc(doc(db, "user_companies", existing.id));
    } else {
      await setDoc(doc(db, "user_companies", `${userId}_${companyId}`), {
        userId,
        companyId,
        isPrimary: false,
      });
    }
    fetchUsers();
  };

  const startEditRestrictions = async (userId: string) => {
    setEditingRestrictions(userId);
    const snap = await getDocs(
      query(collection(db, "user_restrictions"), where("userId", "==", userId)),
    );
    setRestrictions(
      snap.docs.map((d) => ({ id: d.id, ...d.data() })) as UserRestriction[],
    );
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

  const toggleSelectAll = () => {
    setSelectedIds((prev) =>
      prev.size === sortedUsers.length
        ? new Set()
        : new Set(sortedUsers.map((u) => u.id)),
    );
  };

  const clearSelection = () => setSelectedIds(new Set());

  const handleBulkStatusUpdate = async (isActive: boolean) => {
    setBulkLoading(true);
    try {
      const batch = writeBatch(db);
      selectedIds.forEach((id) => {
        batch.update(doc(db, "user_accounts", id), {
          isActive,
          updatedAt: new Date(),
        });
      });
      await batch.commit();
      addToast({
        type: "success",
        title: `${isActive ? "Activated" : "Deactivated"} ${selectedIds.size} user(s)`,
      });
      clearSelection();
      fetchUsers();
    } catch {
      addToast({ type: "error", title: "Bulk status update failed" });
    }
    setBulkLoading(false);
  };

  const handleBulkDelete = async () => {
    try {
      const batch = writeBatch(db);
      selectedIds.forEach((id) => batch.delete(doc(db, "user_accounts", id)));
      await batch.commit();
      addToast({
        type: "success",
        title: `Deleted ${selectedIds.size} user(s)`,
      });
      clearSelection();
      fetchUsers();
    } catch {
      addToast({ type: "error", title: "Bulk delete failed" });
    }
  };

  const selectedCount = selectedIds.size;
  const editingUser = users.find((u) => u.id === editingRestrictions);

  return {
    canView,
    canAdd,
    canEdit,
    canDelete,
    users,
    searchQuery,
    setSearchQuery,
    loading,
    showForm,
    setShowForm,
    editingId,
    setEditingId,
    formData,
    setFormData,
    editingRestrictions,
    setEditingRestrictions,
    restrictions,
    setRestrictions,
    companies,
    editingUser,
    selectedIds,
    bulkLoading,
    showImport,
    setShowImport,
    csvPreview,
    csvFileName,
    importing,
    importStats,
    fileInputRef,
    fetchUsers,
    handleSubmit,
    handleDelete,
    handleToggleStatus,
    toggleRestriction,
    toggleCompanyAssignment,
    startEditRestrictions,
    toggleSelect,
    toggleSelectAll,
    clearSelection,
    handleFileSelect,
    handleImport,
    resetImport,
    handleBulkStatusUpdate,
    handleBulkDelete,
    sortedUsers,
    handleSort,
    sortConfig,
    selectedCount,
  };
}
