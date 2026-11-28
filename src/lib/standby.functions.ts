import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertAdmin } from "@/lib/admin-check";

export const submitStandby = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ driverId: z.string().uuid(), date: z.iso.date(), notes: z.string().trim().max(500) }).parse(input))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { data: driver, error } = await context.supabase.from("drivers").select("id, profile:profiles!inner(full_name,is_active), vehicle:vehicles(model,plate_number)").eq("id", data.driverId).single();
    if (error || !driver?.profile.is_active) throw new Error("رانندهٔ فعال یافت نشد");
    const { data: row, error: saveError } = await context.supabase.from("standby_records").insert({
      driver_id: driver.id, driver_name: driver.profile.full_name,
      vehicle_label: driver.vehicle ? `${driver.vehicle.model} — ${driver.vehicle.plate_number}` : null,
      duty_date: data.date, notes: data.notes || null, created_by: context.userId,
    }).select("*").single();
    if (saveError) throw new Error(saveError.message);
    return row;
  });

export const cancelStandby = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { data: removed, error } = await context.supabase.from("standby_records").delete().eq("id", data.id).select("id");
    if (error || !removed?.length) throw new Error("مهلت لغو تمام شده است؛ سابقه قابل تغییر نیست");
    return { ok: true };
  });