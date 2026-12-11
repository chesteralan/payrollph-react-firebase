import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import {
  buildClaims,
  type CompanyAssignment,
  type RestrictionRecord,
} from "./claimsBuilder";

export {
  buildClaims,
  canManageUsers,
  type CompanyAssignment,
  type RestrictionRecord,
  type UserClaims,
} from "./claimsBuilder";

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

  const companies: CompanyAssignment[] = companiesSnap.docs.map((doc) => ({
    companyId: String(doc.data().companyId ?? ""),
  }));
  const restrictions = readRestrictions([
    restrictionsSnap,
    legacyRestrictionsSnap,
  ]);

  await getAuth().setCustomUserClaims(
    userId,
    buildClaims(companies, restrictions),
  );
}

export async function clearUserClaims(userId: string): Promise<void> {
  await getAuth().setCustomUserClaims(userId, null);
}
