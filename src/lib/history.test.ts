import { describe, expect, it } from "vitest";
import { canCancelStandby, historyFilterSchema, historyPage, STANDBY_CANCEL_SECONDS } from "./history";

describe("standby history rules", () => {
  it("allows cancellation only during the exact 15-second window", () => {
    const created = Date.parse("2026-11-28T08:00:00Z");
    const finalizes = new Date(created + STANDBY_CANCEL_SECONDS * 1000).toISOString();
    expect(finalizes).toBe("2026-11-28T08:00:15.000Z");
    expect(canCancelStandby(finalizes, created + 14999)).toBe(true);
    expect(canCancelStandby(finalizes, created + 15000)).toBe(false);
    expect(canCancelStandby(finalizes, created + 60000)).toBe(false);
  });
  it("pages long-term history without discarding the next page", () => {
    const rows = Array.from({ length: 21 }, (_, i) => ({ id: String(i), date: "2026-11-28" }));
    const page = historyPage(rows, (r) => r.date);
    expect(page.rows.length).toBe(20);
    expect(page.next).toEqual({ date: "2026-11-28", id: "19" });
    expect(historyPage(rows.slice(20), (r) => r.date).rows[0]?.id).toBe("20");
  });
  it("accepts past dates and rejects reversed or invalid date ranges", () => {
    expect(historyFilterSchema.safeParse({ from: "2000-01-01", to: "2026-11-28" }).success).toBe(true);
    expect(historyFilterSchema.safeParse({ from: "2026-11-28", to: "2000-01-01" }).success).toBe(false);
    expect(historyFilterSchema.safeParse({ from: "2026-02-30", to: "2026-12-01" }).success).toBe(false);
  });
});