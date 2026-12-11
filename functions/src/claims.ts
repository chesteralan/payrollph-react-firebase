import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";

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
  const companyIds = [...new Set(companies.map((c) => c.companyId).filter(Boolean))];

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

const readRestrictions = (docs: FirebaseFirestore.QuerySnapshot[]) =>
  docs.flatMap((snap) =>
    snap.docs.map((doc) => doc.data() as RestrictionRecord),
  );

/**
 * Recompute and persist a user's claims from their current company and
 * permission documents. Safe to call repeatedly.
 */
export async function syncUserClaims(userId: string): Promise<void> {
  const db = getFirestore();
  const [companiesSnap, restrictionsSnap, legacyRestrictionsSnap] =
    await Promise.all([
      db.collection("user_companies").where("userId", "==", userId).get(),
      db.collection("user_restrictions").where("userId", "==", userId).get(),
      db
        .collection("user_accounts_restrictions")
        .where("userId", "==", userId)
        .get(),
    ]);

  const companies = companiesSnap.docs.map((doc) => ({
    companyId: String(doc.data().companyId ?? ""),
  }));
  const restrictions = readRestrictions([
    restrictionsSnap,
    legacyRestrictionsSnap,
  ]);

  await getAuth().setCustomUserClaims(userId, buildClaims(companies, restrictions));
}

export async function clearUserClaims(userId: string): Promise<void> {
  await getAuth().setCustomUserClaims(userId, null);
}

interface TokenClaims {
  restrictions?: Record<string, Record<string, Record<string, boolean>>>;
}

/** Whether a caller may run user-management operations (backfill, sync). */
export function canManageUsers(claims: unknown): boolean {
  const restrictions = (claims as TokenClaims | undefined)?.restrictions;
  return restrictions?.["system"]?.["users"]?.["edit"] === true;
}
