import { Button } from "@/components/ui/Button";
import { Plus, Upload } from "lucide-react";
import { BulkActionBar } from "./BulkActionBar";
import { UserForm } from "./UserForm";
import { UserImportCard } from "./UserImportCard";
import { UserPermissionsCard } from "./UserPermissionsCard";
import { UsersTable } from "./UsersTable";
import { useUsersPage } from "./useUsersPage";

export function UsersPage() {
  const {
    canView,
    canAdd,
    canEdit,
    canDelete,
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
  } = useUsersPage();

  if (!canView("system", "users"))
    return <div className="text-center py-12 text-gray-500">Access denied</div>;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-gray-900">User Accounts</h1>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => setShowImport(true)}>
            <Upload className="w-4 h-4 mr-2" />
            Import CSV
          </Button>
          {canAdd("system", "users") && (
            <Button onClick={() => setShowForm(!showForm)}>
              <Plus className="w-4 h-4 mr-2" />
              Add User
            </Button>
          )}
        </div>
      </div>

      <BulkActionBar
        selectedCount={selectedCount}
        bulkLoading={bulkLoading}
        canEdit={canEdit}
        canDelete={canDelete}
        onActivate={() => handleBulkStatusUpdate(true)}
        onDeactivate={() => handleBulkStatusUpdate(false)}
        onDelete={handleBulkDelete}
        onClearSelection={clearSelection}
      />

      <UserForm
        isOpen={showForm}
        editingId={editingId}
        formData={formData}
        onChange={setFormData}
        onSubmit={handleSubmit}
        onCancel={() => {
          setShowForm(false);
          setEditingId(null);
        }}
      />

      {showImport && (
        <UserImportCard
          csvPreview={csvPreview}
          csvFileName={csvFileName}
          importStats={importStats}
          importing={importing}
          fileInputRef={fileInputRef}
          onFileSelect={handleFileSelect}
          onImport={handleImport}
          onReset={resetImport}
        />
      )}

      {editingRestrictions && (
        <UserPermissionsCard
          editingRestrictions={editingRestrictions}
          restrictions={restrictions}
          companies={companies.filter((company) => !company.isDeleted)}
          assignedCompanyIds={editingUser?.companyIds ?? []}
          onToggleCompany={toggleCompanyAssignment}
          onToggleRestriction={toggleRestriction}
          onClose={() => {
            setEditingRestrictions(null);
            setRestrictions([]);
            fetchUsers();
          }}
        />
      )}

      <UsersTable
        sortedUsers={sortedUsers}
        searchQuery={searchQuery}
        loading={loading}
        selectedIds={selectedIds}
        sortConfig={sortConfig}
        canEdit={canEdit}
        canDelete={canDelete}
        onSearchChange={setSearchQuery}
        onToggleSelect={toggleSelect}
        onToggleSelectAll={toggleSelectAll}
        onSort={handleSort}
        onEditRestrictions={startEditRestrictions}
        onToggleStatus={handleToggleStatus}
        onEdit={(user) => {
          setEditingId(user.id);
          setFormData({
            username: user.username,
            email: user.email,
            displayName: user.displayName,
            password: "",
          });
          setShowForm(true);
        }}
        onDelete={handleDelete}
      />
    </div>
  );
}
