import { initializeApp } from "firebase-admin/app";
import {
  onDocumentDeleted,
  onDocumentWritten,
} from "firebase-functions/v2/firestore";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { HttpsError, onCall } from "firebase-functions/v2/https";
import { getFirestore } from "firebase-admin/firestore";
import {
  canManageUsers,
  clearUserClaims,
  syncUserClaims,
} from "./claims";
import { runDueReports } from "./scheduledReports";

initializeApp();

// Recompute a user's custom claims whenever their assignments, restrictions,
// or account document change.
export const syncClaimsOnCompanyChange = onDocumentWritten(
  "user_companies/{docId}",
  async (event) => {
    const userId =
      event.data?.after.data()?.userId ?? event.data?.before.data()?.userId;
    if (typeof userId === "string" && userId) {
      await syncUserClaims(userId);
    }
  },
);

export const syncClaimsOnRestrictionChange = onDocumentWritten(
  "user_restrictions/{docId}",
  async (event) => {
    const userId =
      event.data?.after.data()?.userId ?? event.data?.before.data()?.userId;
    if (typeof userId === "string" && userId) {
      await syncUserClaims(userId);
    }
  },
);

export const syncClaimsOnLegacyRestrictionChange = onDocumentWritten(
  "user_accounts_restrictions/{docId}",
  async (event) => {
    const userId =
      event.data?.after.data()?.userId ?? event.data?.before.data()?.userId;
    if (typeof userId === "string" && userId) {
      await syncUserClaims(userId);
    }
  },
);

export const syncClaimsOnUserAccountWrite = onDocumentWritten(
  "user_accounts/{userId}",
  async (event) => {
    const userId = event.params.userId;
    if (!event.data?.after.exists) {
      await clearUserClaims(userId);
      return;
    }
    await syncUserClaims(userId);
  },
);

export const clearClaimsOnUserDelete = onDocumentDeleted(
  "user_accounts/{userId}",
  async (event) => {
    await clearUserClaims(event.params.userId);
  },
);

// Generate and deliver scheduled reports every 15 minutes.
export const processScheduledReports = onSchedule(
  { schedule: "every 15 minutes", timeZone: "Asia/Manila" },
  async () => {
    await runDueReports();
  },
);

// One-off backfill for existing users after deploying the claims model.
export const backfillUserClaims = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError("unauthenticated", "Sign in first");
  }
  if (!canManageUsers(request.auth.token)) {
    throw new HttpsError(
      "permission-denied",
      "Requires system.users.edit permission",
    );
  }

  const snap = await getFirestore().collection("user_accounts").get();
  for (const doc of snap.docs) {
    await syncUserClaims(doc.id);
  }
  return { count: snap.size };
});
