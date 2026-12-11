export interface CompanyAssignment {
  companyId: string;
}

export interface RestrictionRecord {
  department: string;
  section: string;
  canView?: boolean;
  canAdd?: boolean;
  canEdit?: boolean;
  canDelete?: boolean;
}

export interface UserClaims {
  companyIds: string[];
  restrictions: Record<string, Record<string, Record<string, boolean>>>;
  permissionsVersion: number;
}

interface TokenClaims {
  restrictions?: Record<string, Record<string, Record<string, boolean>>>;
}

/**
 * Convert the app's assignment/restriction documents into the custom-claim
 * shape read by firestore.rules.
 *
 * restrictions: { department: { section: { view, add, edit, delete } } }
 */
export function buildClaims(
  companies: CompanyAssignment[],
  restrictions: RestrictionRecord[],
): UserClaims {
  const companyIds = [
    ...new Set(companies.map((c) => c.companyId).filter(Boolean)),
  ];

  const restrictionsMap: UserClaims["restrictions"] = {};
  for (const restriction of restrictions) {
    const { department, section } = restriction;
    if (!department || !section) continue;
    restrictionsMap[department] ??= {};
    restrictionsMap[department][section] = {
      view: restriction.canView === true,
      add: restriction.canAdd === true,
      edit: restriction.canEdit === true,
      delete: restriction.canDelete === true,
    };
  }

  return { companyIds, restrictions: restrictionsMap, permissionsVersion: 1 };
}

/** Whether a caller may run user-management operations (backfill, sync). */
export function canManageUsers(claims: unknown): boolean {
  const restrictions = (claims as TokenClaims | undefined)?.restrictions;
  return restrictions?.["system"]?.["users"]?.["edit"] === true;
}
