// Firebase Security Rules Tests
// Run with: npx firebase emulators:exec --only firestore "npx vitest run src/test/security.rules.test.ts"
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import {
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import { existsSync, readFileSync } from "fs";
import { resolve } from "path";
import {
  buildClaims,
  type RestrictionRecord,
} from "../../../../functions/src/claimsBuilder";

let testEnv: RulesTestEnvironment;

const PROJECT_ID = "payroll-test";
const HAS_FIRESTORE_EMULATOR = Boolean(process.env.FIRESTORE_EMULATOR_HOST);

beforeAll(async () => {
  if (!HAS_FIRESTORE_EMULATOR) {
    return;
  }

  // Load the firestore.rules file (repo root, or one level up when run from apps/web)
  const findRulesFile = (): string => {
    let dir = process.cwd();
    for (let i = 0; i < 4; i++) {
      const candidate = resolve(dir, "firestore.rules");
      if (existsSync(candidate)) return candidate;
      dir = resolve(dir, "..");
    }
    throw new Error("firestore.rules not found from " + process.cwd());
  };
  const rules = readFileSync(findRulesFile(), "utf8");

  // Initialize test environment with the rules
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules,
    },
  });
});

afterAll(async () => {
  if (testEnv) {
    await testEnv.cleanup();
  }
});

const describeIfFirestoreEmulator = HAS_FIRESTORE_EMULATOR
  ? describe
  : describe.skip;

describeIfFirestoreEmulator("Firestore Security Rules", () => {
  describe("Users Collection", () => {
    it("should allow authenticated user to read own user doc", async () => {
      const user = testEnv.authenticatedContext("user1", {
        email: "test@example.com",
      });

      // Create a user doc first (bypassing rules as admin)
      await testEnv.withSecurityRulesDisabled(async (context) => {
        await context.firestore().collection("user_accounts").doc("user1").set({
          email: "test@example.com",
          displayName: "Test User",
          isActive: true,
        });
      });

      // User should be able to read their own doc
      const doc = user.firestore().collection("user_accounts").doc("user1");
      await expect(doc.get()).resolves.toBeDefined();
    });

    it("should not allow user to read other user docs", async () => {
      const user = testEnv.authenticatedContext("user1", {
        email: "test@example.com",
      });

      // Create another user doc
      await testEnv.withSecurityRulesDisabled(async (context) => {
        await context.firestore().collection("user_accounts").doc("user2").set({
          email: "other@example.com",
          displayName: "Other User",
          isActive: true,
        });
      });

      // User should NOT be able to read other user's doc
      const doc = user.firestore().collection("user_accounts").doc("user2");
      await expect(doc.get()).rejects.toThrow();
    });

    it("should not allow unauthenticated access", async () => {
      const unauthed = testEnv.unauthenticatedContext();

      await testEnv.withSecurityRulesDisabled(async (context) => {
        await context.firestore().collection("user_accounts").doc("user1").set({
          email: "test@example.com",
        });
      });

      const doc = unauthed.firestore().collection("user_accounts").doc("user1");
      await expect(doc.get()).rejects.toThrow();
    });
  });

  describe("Companies Collection", () => {
    it("should allow user with company access to read company", async () => {
      const user = testEnv.authenticatedContext("user1", {
        email: "test@example.com",
        companyIds: ["company1"],
      });

      await testEnv.withSecurityRulesDisabled(async (context) => {
        await context.firestore().collection("companies").doc("company1").set({
          name: "Test Company",
          isActive: true,
        });
      });

      const doc = user.firestore().collection("companies").doc("company1");
      await expect(doc.get()).resolves.toBeDefined();
    });

    it("should not allow user without company access to read", async () => {
      const user = testEnv.authenticatedContext("user1", {
        email: "test@example.com",
        companyIds: ["company2"],
      });

      await testEnv.withSecurityRulesDisabled(async (context) => {
        await context.firestore().collection("companies").doc("company1").set({
          name: "Test Company",
          isActive: true,
        });
      });

      const doc = user.firestore().collection("companies").doc("company1");
      await expect(doc.get()).rejects.toThrow();
    });
  });

  describe("Employees Collection", () => {
    it("should allow read with proper permissions", async () => {
      const user = testEnv.authenticatedContext("user1", {
        email: "test@example.com",
        companyIds: ["company1"],
        restrictions: {
          employees: { employees: { view: true } },
        },
      });

      await testEnv.withSecurityRulesDisabled(async (context) => {
        await context.firestore().collection("employees").doc("emp1").set({
          nameId: "name1",
          companyId: "company1",
          employeeCode: "EMP001",
          isActive: true,
        });
      });

      const doc = user.firestore().collection("employees").doc("emp1");
      await expect(doc.get()).resolves.toBeDefined();
    });

    it("should not allow read without view permission", async () => {
      const user = testEnv.authenticatedContext("user1", {
        email: "test@example.com",
        companyIds: ["company1"],
        restrictions: {
          employees: { employees: { view: false } },
        },
      });

      await testEnv.withSecurityRulesDisabled(async (context) => {
        await context.firestore().collection("employees").doc("emp1").set({
          nameId: "name1",
          companyId: "company1",
          employeeCode: "EMP001",
        });
      });

      const doc = user.firestore().collection("employees").doc("emp1");
      await expect(doc.get()).rejects.toThrow();
    });
  });

  describe("Payroll Collection", () => {
    it("allows reading payroll for the user's company", async () => {
      const user = testEnv.authenticatedContext("user1", {
        email: "test@example.com",
        companyIds: ["company1"],
        restrictions: { payroll: { payroll: { view: true } } },
      });

      await testEnv.withSecurityRulesDisabled(async (context) => {
        await context.firestore().collection("payroll").doc("pay1").set({
          companyId: "company1",
          name: "June payroll",
          status: "draft",
        });
      });

      const doc = user.firestore().collection("payroll").doc("pay1");
      await expect(doc.get()).resolves.toBeDefined();
    });

    it("denies reading payroll for another company", async () => {
      const user = testEnv.authenticatedContext("user1", {
        email: "test@example.com",
        companyIds: ["company2"],
        restrictions: { payroll: { payroll: { view: true } } },
      });

      await testEnv.withSecurityRulesDisabled(async (context) => {
        await context.firestore().collection("payroll").doc("pay1").set({
          companyId: "company1",
          name: "June payroll",
          status: "draft",
        });
      });

      const doc = user.firestore().collection("payroll").doc("pay1");
      await expect(doc.get()).rejects.toThrow();
    });

    it("falls back to user_accounts claims when no custom claims exist", async () => {
      const user = testEnv.authenticatedContext("legacy-user", {
        email: "legacy@example.com",
      });

      await testEnv.withSecurityRulesDisabled(async (context) => {
        await context
          .firestore()
          .collection("user_accounts")
          .doc("legacy-user")
          .set({
            email: "legacy@example.com",
            isActive: true,
            companyIds: ["company1"],
            restrictions: { payroll: { payroll: { view: true } } },
          });
        await context.firestore().collection("payroll").doc("pay1").set({
          companyId: "company1",
          name: "June payroll",
          status: "draft",
        });
      });

      const doc = user.firestore().collection("payroll").doc("pay1");
      await expect(doc.get()).resolves.toBeDefined();
    });
  });

  describe("User Settings Collection", () => {
    it("allows reading own settings", async () => {
      const user = testEnv.authenticatedContext("user1", {
        email: "test@example.com",
      });

      await testEnv.withSecurityRulesDisabled(async (context) => {
        await context.firestore().collection("user_settings").doc("s1").set({
          userId: "user1",
          theme: "light",
        });
      });

      const doc = user.firestore().collection("user_settings").doc("s1");
      await expect(doc.get()).resolves.toBeDefined();
    });

    it("denies reading another user's settings", async () => {
      const user = testEnv.authenticatedContext("user1", {
        email: "test@example.com",
      });

      await testEnv.withSecurityRulesDisabled(async (context) => {
        await context.firestore().collection("user_settings").doc("s2").set({
          userId: "user2",
          theme: "dark",
        });
      });

      const doc = user.firestore().collection("user_settings").doc("s2");
      await expect(doc.get()).rejects.toThrow();
    });
  });

  describe("Audit Logs Collection", () => {
    it("should allow creating audit logs for authenticated users", async () => {
      const user = testEnv.authenticatedContext("user1", {
        email: "test@example.com",
      });

      const doc = user.firestore().collection("system_audit").doc();
      await expect(
        doc.set({
          userId: "user1",
          userName: "Test User",
          action: "login",
          module: "auth",
          description: "User logged in",
          timestamp: new Date(),
        }),
      ).resolves.toBeUndefined();
    });

    it("should not allow updating audit logs", async () => {
      const user = testEnv.authenticatedContext("user1", {
        email: "test@example.com",
      });

      // First create a log as admin
      let logId: string;
      await testEnv.withSecurityRulesDisabled(async (context) => {
        const doc = await context.firestore().collection("system_audit").add({
          userId: "user1",
          action: "login",
          module: "auth",
          description: "Test",
          timestamp: new Date(),
        });
        logId = doc.id;
      });

      // Try to update
      const doc = user.firestore().collection("system_audit").doc(logId);
      await expect(doc.update({ description: "Updated" })).rejects.toThrow();
    });
  });

  describe("End-to-end claim provisioning", () => {
    const seedUser = async (
      context: Parameters<
        Parameters<RulesTestEnvironment["withSecurityRulesDisabled"]>[0]
      >[0],
    ): Promise<ReturnType<typeof buildClaims>> => {
      const firestore = context.firestore();
      await firestore.collection("user_accounts").doc("e2e-user").set({
        email: "e2e@example.com",
        isActive: true,
      });
      await firestore
        .collection("user_companies")
        .doc("e2e-user_company1")
        .set({ userId: "e2e-user", companyId: "company1", isPrimary: true });
      await firestore
        .collection("user_restrictions")
        .doc("e2e-user_payroll_payroll")
        .set({
          userId: "e2e-user",
          department: "payroll",
          section: "payroll",
          canView: true,
          canAdd: true,
          canEdit: true,
          canDelete: false,
        });

      const [companies, restrictions] = await Promise.all([
        firestore
          .collection("user_companies")
          .where("userId", "==", "e2e-user")
          .get(),
        firestore
          .collection("user_restrictions")
          .where("userId", "==", "e2e-user")
          .get(),
      ]);

      return buildClaims(
        companies.docs.map((doc) => ({
          companyId: String(doc.data().companyId),
        })),
        restrictions.docs.map((doc) => doc.data() as RestrictionRecord),
      );
    };

    it("derives claims from documents that the rules accept", async () => {
      let claims: ReturnType<typeof buildClaims> | undefined;
      await testEnv.withSecurityRulesDisabled(async (context) => {
        claims = await seedUser(context);
        await context.firestore().collection("payroll").doc("e2e-payroll").set({
          companyId: "company1",
          name: "E2E payroll",
          status: "draft",
        });
      });

      expect(claims?.companyIds).toEqual(["company1"]);

      const user = testEnv.authenticatedContext("e2e-user", claims);
      const doc = user.firestore().collection("payroll").doc("e2e-payroll");
      await expect(doc.get()).resolves.toBeDefined();
    });

    it("denies the derived claims for an unassigned company", async () => {
      let claims: ReturnType<typeof buildClaims> | undefined;
      await testEnv.withSecurityRulesDisabled(async (context) => {
        claims = await seedUser(context);
        await context
          .firestore()
          .collection("payroll")
          .doc("e2e-other-payroll")
          .set({
            companyId: "company2",
            name: "Other company payroll",
            status: "draft",
          });
      });

      const user = testEnv.authenticatedContext("e2e-user", claims);
      const doc = user.firestore().collection("payroll").doc("e2e-other-payroll");
      await expect(doc.get()).rejects.toThrow();
    });
  });
});
