import { describe, it, expect } from "vitest";
import { buildClaims, canManageUsers } from "../src/claimsBuilder";

describe("buildClaims", () => {
  it("deduplicates company ids", () => {
    const claims = buildClaims(
      [{ companyId: "c1" }, { companyId: "c2" }, { companyId: "c1" }],
      [],
    );
    expect(claims.companyIds).toEqual(["c1", "c2"]);
  });

  it("maps restriction documents to the rules permission shape", () => {
    const claims = buildClaims(
      [],
      [
        {
          department: "payroll",
          section: "payroll",
          canView: true,
          canAdd: false,
          canEdit: true,
          canDelete: false,
        },
      ],
    );
    expect(claims.restrictions).toEqual({
      payroll: {
        payroll: { view: true, add: false, edit: true, delete: false },
      },
    });
  });

  it("returns empty structures for users with no assignments", () => {
    expect(buildClaims([], [])).toEqual({
      companyIds: [],
      restrictions: {},
      permissionsVersion: 1,
    });
  });
});

describe("canManageUsers", () => {
  it("allows users with system.users.edit", () => {
    expect(
      canManageUsers({
        restrictions: { system: { users: { edit: true } } },
      }),
    ).toBe(true);
  });

  it("denies users without the edit permission", () => {
    expect(canManageUsers({ restrictions: { system: { users: { edit: false } } } })).toBe(
      false,
    );
    expect(canManageUsers(undefined)).toBe(false);
  });
});
