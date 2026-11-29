import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ rows: [] as Array<{ id: string; kind: string; mission_date: string; stops: [] }> }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: () => {
    let rows = [...state.rows];
    const chain = {
      select: () => chain,
      eq: (key: string, value: string) => { rows = rows.filter((row) => row[key as keyof typeof row] === value); return chain; },
      gte: () => chain,
      lte: () => chain,
      order: () => chain,
      limit: (count: number) => { rows = rows.slice(0, count); return chain; },
      then: (resolve: (value: unknown) => unknown) => Promise.resolve({ data: rows, error: null }).then(resolve),
    };
    return chain;
  } },
}));
import { QueryClient } from "@tanstack/react-query";
import { missionHistoryQuery, missionsByDateQuery } from "./queries";

beforeEach(() => {
  state.rows = ["morning", "afternoon", "mission"].map((kind, index) => ({ id: String(index), kind, mission_date: "2026-11-29", stops: [] }));
});
describe("mission and service separation", () => {
  it("excludes both morning and afternoon services from mission history", async () => {
    const client = new QueryClient();
    const result = await client.fetchQuery(missionHistoryQuery({ from: "2026-11-29", to: "2026-11-29" }));
    expect(result.rows.map((row) => row.kind)).toEqual(["mission"]);
  });
  it("still exposes service arrangements to the shared day query", async () => {
    const client = new QueryClient();
    const result = await client.fetchQuery(missionsByDateQuery("2026-11-29"));
    expect(result.map((row) => row.kind)).toEqual(["morning", "afternoon", "mission"]);
  });
  it("filters services before the bounded history page is selected", async () => {
    state.rows = Array.from({ length: 25 }, (_, index) => ({ id: String(index), kind: "morning", mission_date: "2026-11-29", stops: [] }));
    state.rows.push({ id: "independent", kind: "mission", mission_date: "2026-11-29", stops: [] });
    const client = new QueryClient();
    const result = await client.fetchQuery(missionHistoryQuery({ from: "2026-11-29", to: "2026-11-29" }));
    expect(result.rows.map((row) => row.id)).toEqual(["independent"]);
  });
});