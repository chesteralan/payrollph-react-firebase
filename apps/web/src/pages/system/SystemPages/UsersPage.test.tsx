import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { UsersPage } from "./UsersPage";
import { renderWithProviders } from "@/test/page-test-utils";
import { addMockDocs, clearMockDocs } from "../../../__mocks__/firebase";

beforeEach(() => {
  clearMockDocs();
  vi.clearAllMocks();
});

vi.mock("@/hooks/usePermissions", () => ({
  usePermissions: () => ({
    canView: () => true,
    canAdd: () => true,
    canEdit: () => true,
    canDelete: () => true,
  }),
}));

describe("UsersPage", () => {
  it("renders the user accounts heading", () => {
    addMockDocs("user_accounts", []);
    addMockDocs("user_accounts_restrictions", []);
    renderWithProviders(<UsersPage />);
    expect(
      screen.getByRole("heading", { name: /user accounts/i }),
    ).toBeInTheDocument();
  });

  it("renders the import CSV button", () => {
    addMockDocs("user_accounts", []);
    addMockDocs("user_accounts_restrictions", []);
    renderWithProviders(<UsersPage />);
    expect(
      screen.getByRole("button", { name: /import csv/i }),
    ).toBeInTheDocument();
  });

  it("shows loading state initially", () => {
    addMockDocs("user_accounts", []);
    addMockDocs("user_accounts_restrictions", []);
    renderWithProviders(<UsersPage />);
    expect(screen.getByText(/loading/i)).toBeInTheDocument();
  });

  it("shows company assignments in the manage access panel", async () => {
    addMockDocs("user_accounts", [
      {
        id: "u1",
        username: "alice",
        displayName: "Alice",
        email: "alice@example.com",
        isActive: true,
      },
    ]);
    addMockDocs("user_restrictions", []);
    addMockDocs("companies", [{ id: "c1", name: "Acme Corp", isActive: true }]);
    addMockDocs("user_companies", [
      { id: "u1_c1", userId: "u1", companyId: "c1", isPrimary: true },
    ]);

    renderWithProviders(<UsersPage />);

    fireEvent.click(await screen.findByTitle("Manage Permissions"));

    expect(await screen.findByText("Manage Access")).toBeInTheDocument();
    expect(await screen.findByLabelText("Acme Corp")).toBeChecked();
  });
});
