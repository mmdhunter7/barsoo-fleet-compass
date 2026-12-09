import { beforeEach, describe, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({ admin: true, avatar: "other-user/photo.png", driverError: false, calls: [] as string[], removed: [] as string[] }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: "authenticated" }));
vi.mock("@tanstack/react-start", () => ({ createServerFn: () => {
  let authenticated = false;
  const chain = {
    middleware: () => { authenticated = true; return chain; },
    inputValidator: () => chain,
    handler: (fn: (args: { data: unknown; context?: unknown }) => unknown) => (args: { data: unknown; context?: unknown }) => {
      if (authenticated && !args.context) throw new Error("Unauthorized");
      return fn(args);
    },
  };
  return chain;
} }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {
  auth: { admin: {
    createUser: async () => { state.calls.push("create-user"); return { data: { user: { id: "target-user" } }, error: null }; },
    updateUserById: async () => ({ error: null }),
    deleteUser: async () => { state.calls.push("delete-user"); return { error: null }; },
  } },
  storage: { from: () => ({ remove: async (paths: string[]) => { state.removed.push(...paths); } }) },
  from: (table: string) => {
    const response = () => ({ data: table === "user_roles" ? [{ role: "driver" }] : { avatar_url: state.avatar }, error: table === "drivers" && state.driverError ? { message: 'violates constraint "drivers_vehicle_id_fkey"' } : null, count: 0 });
    const chain = { select: () => chain, eq: () => chain, insert: () => chain, update: () => chain,
      maybeSingle: async () => ({ ...response(), data: table === "user_roles" ? { role: "driver" } : response().data }),
      then: (resolve: (v: unknown) => unknown) => Promise.resolve(response()).then(resolve) };
    return chain;
  },
} }));
import { bootstrapAdmin, createPerson, updatePerson, deletePerson } from "./users.functions";
const context = { userId: "admin-user", supabase: { rpc: async () => ({ data: state.admin }) } };
type Invoke = (args: { data: unknown; context?: typeof context }) => Promise<unknown>;
const person = { role: "driver", id: "target-user", username: "driver", password: "password", fullName: "راننده آزمایشی", driver: { vehicleId: "invalid-reference", monthlySalary: 0 } };
beforeEach(() => { state.admin = true; state.avatar = "other-user/photo.png"; state.calls = []; state.removed = []; state.driverError = false; });
describe("selected account security fixes", () => {
  it("rejects unauthenticated first-admin creation before creating an account", () => {
    expect(() => (bootstrapAdmin as unknown as Invoke)({ data: person })).toThrow("Unauthorized");
    expect(state.calls).toEqual([]);
  });
  it("rejects first-admin creation by a non-admin", async () => {
    state.admin = false;
    await expect((bootstrapAdmin as unknown as Invoke)({ data: person, context })).rejects.toThrow();
    expect(state.calls).toEqual([]);
  });
  it("does not delete a foreign avatar when removing a user", async () => {
    await (deletePerson as unknown as Invoke)({ data: { id: "target-user" }, context });
    expect(state.calls).toContain("delete-user");
    expect(state.removed).toEqual([]);
  });
  it("still deletes the removed user's own avatar", async () => {
    state.avatar = "target-user/photo.png";
    await (deletePerson as unknown as Invoke)({ data: { id: "target-user" }, context });
    expect(state.removed).toEqual(["target-user/photo.png"]);
  });
  it("sanitizes failed driver creation", async () => {
    state.driverError = true;
    await expect((createPerson as unknown as Invoke)({ data: person, context })).rejects.toThrow("ذخیره اطلاعات انجام نشد");
    expect(state.calls).toContain("delete-user");
  });
  it("sanitizes failed driver editing", async () => {
    state.driverError = true;
    await expect((updatePerson as unknown as Invoke)({ data: person, context })).rejects.toThrow("ذخیره اطلاعات انجام نشد");
  });
});