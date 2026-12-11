import { describe, it, expect, vi } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { UserPermissionsCard } from "./UserPermissionsCard";
import { renderWithProviders } from "@/test/page-test-utils";
import type { UserRestriction } from "@/types";

const defaultProps = {
  editingRestrictions: "user-123",
  restrictions: [] as UserRestriction[],
  companies: [{ id: "company-1", name: "Acme Corp" }],
  assignedCompanyIds: ["company-1"],
  onToggleCompany: vi.fn(),
  onToggleRestriction: vi.fn(),
  onClose: vi.fn(),
};

describe("UserPermissionsCard", () => {
  it("renders the manage access heading", () => {
    renderWithProviders(<UserPermissionsCard {...defaultProps} />);
    expect(
      screen.getByRole("heading", { name: /manage access/i }),
    ).toBeInTheDocument();
  });

  it("renders company assignments", () => {
    renderWithProviders(<UserPermissionsCard {...defaultProps} />);
    expect(screen.getByLabelText("Acme Corp")).toBeChecked();
  });

  it("toggles a company assignment", () => {
    renderWithProviders(<UserPermissionsCard {...defaultProps} />);
    fireEvent.click(screen.getByLabelText("Acme Corp"));
    expect(defaultProps.onToggleCompany).toHaveBeenCalledWith(
      "user-123",
      "company-1",
    );
  });

  it("renders the done button", () => {
    renderWithProviders(<UserPermissionsCard {...defaultProps} />);
    expect(screen.getByRole("button", { name: /done/i })).toBeInTheDocument();
  });

  it("renders department rows from constants", () => {
    renderWithProviders(<UserPermissionsCard {...defaultProps} />);
    expect(screen.getAllByText(/payroll/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/employees/i).length).toBeGreaterThan(0);
  });
});
