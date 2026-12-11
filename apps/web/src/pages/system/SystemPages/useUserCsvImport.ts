import { useRef, useState } from "react";
import type { ChangeEvent } from "react";
import { addDoc, collection } from "firebase/firestore";
import { db } from "@/config/firebase";
import type { Department, Section, UserAccount } from "@/types";
import type { CsvPreviewRow } from "./UserImportCard";

export function useUserCsvImport(users: UserAccount[], onImported: () => void) {
  const [showImport, setShowImport] = useState(false);
  const [csvPreview, setCsvPreview] = useState<CsvPreviewRow[]>([]);
  const [csvFileName, setCsvFileName] = useState("");
  const [importing, setImporting] = useState(false);
  const [importStats, setImportStats] = useState<{
    success: number;
    failed: number;
    duplicates: number;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileSelect = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCsvFileName(file.name);
    setImportStats(null);

    const reader = new FileReader();
    reader.onload = (event) => {
      const text = event.target?.result as string;
      const lines = text.split("\n").filter((line) => line.trim());

      const startIndex = lines[0]?.toLowerCase().includes("email") ? 1 : 0;

      const existingEmails = new Set(users.map((u) => u.email.toLowerCase()));

      const validRoles = ["admin", "manager", "user"];
      const validDepartments = [
        "payroll",
        "employees",
        "lists",
        "reports",
        "system",
      ];
      const validSections = [
        "payroll",
        "templates",
        "employees",
        "calendar",
        "groups",
        "positions",
        "areas",
        "names",
        "benefits",
        "earnings",
        "deductions",
        "13month",
        "companies",
        "terms",
        "users",
        "audit",
        "database",
      ];

      const preview: CsvPreviewRow[] = [];
      for (let i = startIndex; i < lines.length; i++) {
        const line = lines[i]?.trim();
        if (!line) continue;

        const columns = line.split(",").map((c) => c.trim());

        let email = "",
          firstName = "",
          lastName = "",
          role = "user",
          department = "",
          section = "";
        let isValid = true;
        let error = "";

        if (columns.length >= 3) {
          email = columns[0] || "";
          firstName = columns[1] || "";
          lastName = columns[2] || "";
          if (columns.length >= 4) role = columns[3] || "user";
          if (columns.length >= 5) department = columns[4] || "";
          if (columns.length >= 6) section = columns[5] || "";

          if (!email || !firstName || !lastName) {
            isValid = false;
            error = "Email, firstName, and lastName required";
          } else if (!email.includes("@")) {
            isValid = false;
            error = "Invalid email format";
          } else if (existingEmails.has(email.toLowerCase())) {
            isValid = false;
            error = "Duplicate email";
          } else if (role && !validRoles.includes(role.toLowerCase())) {
            isValid = false;
            error = "Invalid role (must be admin, manager, or user)";
          } else if (
            department &&
            !validDepartments.includes(department.toLowerCase() as Department)
          ) {
            isValid = false;
            error = "Invalid department";
          } else if (
            section &&
            !validSections.includes(section.toLowerCase() as Section)
          ) {
            isValid = false;
            error = "Invalid section";
          }
        } else {
          isValid = false;
          error = "Invalid format (need at least email, firstName, lastName)";
        }

        preview.push({
          email,
          firstName,
          lastName,
          role: role || "user",
          department,
          section,
          isValid,
          error,
        });
      }

      setCsvPreview(preview);
    };
    reader.readAsText(file);
  };

  const handleImport = async () => {
    const validRows = csvPreview.filter((row) => row.isValid);
    if (validRows.length === 0) return;

    setImporting(true);
    let success = 0;
    let failed = 0;
    let duplicates = 0;

    const existingEmails = new Set(users.map((u) => u.email.toLowerCase()));

    for (const row of validRows) {
      const emailLower = row.email.toLowerCase();
      if (existingEmails.has(emailLower)) {
        duplicates++;
        continue;
      }
      try {
        await addDoc(collection(db, "user_accounts"), {
          email: row.email,
          username: row.email.split("@")[0],
          displayName: `${row.firstName} ${row.lastName}`,
          isActive: true,
          createdAt: new Date(),
          updatedAt: new Date(),
          role: row.role || "user",
          department: row.department || "",
          section: row.section || "",
        });
        existingEmails.add(emailLower);
        success++;
      } catch {
        failed++;
      }
    }

    setImportStats({ success, failed, duplicates });
    setImporting(false);
    onImported();
  };

  const resetImport = () => {
    setShowImport(false);
    setCsvPreview([]);
    setCsvFileName("");
    setImportStats(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  return {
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
  };
}
