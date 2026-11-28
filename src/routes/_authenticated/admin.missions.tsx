import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { CalendarClock, Factory, Loader2, Plus, Send, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { EmptyState, PageHeader } from "@/components/app/AppShell";
import { MissionCard } from "@/components/missions/MissionView";
import { StandbyForm, StandbyHistory } from "@/components/missions/StandbyHistory";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { driversQuery, employeesQuery, missionHistoryQuery, settingsQuery } from "@/lib/queries";
import { saveMissions, sendMissionSms } from "@/lib/missions.functions";
import { readError } from "@/lib/errors";
import { formatJalali, toFaDigits } from "@/lib/fa";
import { iranToday } from "@/lib/time";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/admin/missions")({
  head: () => ({ meta: [{ title: "سوابق ماموریت و در اختیار | برسو" }, { name: "description", content: "ثبت ماموریت و سوابق در اختیار رانندگان برسو با جست‌وجوی تاریخی." }, { property: "og:title", content: "سوابق ماموریت و در اختیار | برسو" }, { property: "og:description", content: "سوابق رانندگان برسو، ماموریت‌ها و در اختیار به تفکیک تاریخ." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  loader: ({ context }) =>
    Promise.all([context.queryClient.ensureQueryData(driversQuery), context.queryClient.ensureQueryData(employeesQuery), context.queryClient.ensureQueryData(settingsQuery)]),
  component: MissionsPage,
});

const selectCls = "h-11 w-full rounded-xl border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";

function dayLabel(d: string, i: number) {
  return i === 0 ? "امروز" : i === 1 ? "فردا" : formatJalali(`${d}T12:00:00Z`, { weekday: "long" });
}

function MissionsPage() {
  const queryClient = useQueryClient();
  const smsFn = useServerFn(sendMissionSms);
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => iranToday(i)), []);
  const [date, setDate] = useState(iranToday());
  const [toDate, setToDate] = useState(iranToday());
  const [tab, setTab] = useState<"mission" | "standby">("mission");
  const [cursors, setCursors] = useState<Array<{ date: string; id: string }>>([]);
  const [open, setOpen] = useState(false);
  const [smsBusy, setSmsBusy] = useState<string | null>(null);
  const filter = { from: date, to: toDate, cursor: cursors.at(-1) ?? null };
  const missions = useQuery({ ...missionHistoryQuery(filter), enabled: tab === "mission" && date <= toDate });
  const refresh = () => Promise.all([queryClient.invalidateQueries({ queryKey: ["missions"] }), queryClient.invalidateQueries({ queryKey: ["sms-outbox"] }), queryClient.invalidateQueries({ queryKey: ["standby-history"] })]);
  function selectDay(day: string) { setDate(day); setToDate(day); setCursors([]); }

  async function sendSms(id: string) {
    setSmsBusy(id);
    try {
      const r = await smsFn({ data: { missionIds: [id] } });
      await refresh();
      toast.success(smsResultText(r));
    } catch (err) {
      toast.error(readError(err));
    } finally {
      setSmsBusy(null);
    }
  }

  async function remove(id: string) {
    const { error } = await supabase.from("missions").delete().eq("id", id);
    if (error) return void toast.error("حذف انجام نشد");
    await refresh();
    toast.success("ماموریت حذف شد");
  }

  return (
    <div>
      <PageHeader
        title="ماموریت‌ها و در اختیار"
        actions={<Button variant="hero" size="lg" onClick={() => setOpen(true)}><Plus /> ثبت جدید</Button>}
      />
      <div className="mb-4 flex gap-2"><Button variant={tab === "mission" ? "default" : "outline"} onClick={() => { setTab("mission"); setCursors([]); }}>ماموریت و سرویس</Button><Button variant={tab === "standby" ? "default" : "outline"} onClick={() => { setTab("standby"); setCursors([]); }}>در اختیار</Button></div>
      <div className="mb-4 grid gap-3 sm:grid-cols-2">
        <div className="space-y-1"><Label htmlFor="history-from">از تاریخ</Label><Input id="history-from" type="date" dir="ltr" value={date} onChange={(e) => { setDate(e.target.value); setCursors([]); }} /><p className="text-xs text-muted-foreground">{date ? formatJalali(`${date}T12:00:00Z`) : ""}</p></div>
        <div className="space-y-1"><Label htmlFor="history-to">تا تاریخ</Label><Input id="history-to" type="date" dir="ltr" value={toDate} onChange={(e) => { setToDate(e.target.value); setCursors([]); }} /><p className="text-xs text-muted-foreground">{toDate ? formatJalali(`${toDate}T12:00:00Z`) : ""}</p></div>
      </div>
      <div className="mb-6 flex gap-2 overflow-x-auto pb-1">
        {days.map((d, i) => (
          <Button variant="outline" key={d} onClick={() => selectDay(d)} className={cn("h-auto shrink-0 flex-col rounded-lg px-4 py-2 text-sm", d === date && date === toDate ? "border-primary bg-accent font-bold text-accent-foreground" : "hover:bg-muted")}>
            <div>{dayLabel(d, i)}</div>
            <div className="text-xs text-muted-foreground">{formatJalali(`${d}T12:00:00Z`, { month: "long", day: "numeric" })}</div>
          </Button>
        ))}
      </div>
      {!date || !toDate || date > toDate ? <p role="alert" className="text-destructive">بازهٔ تاریخ معتبر انتخاب کنید.</p> : tab === "standby" ? <StandbyHistory filter={filter} previous={cursors.length ? () => setCursors((c) => c.slice(0, -1)) : null} next={(c) => setCursors((all) => [...all, c])} /> : missions.error ? <p role="alert" className="text-destructive">{readError(missions.error)}</p> : missions.isLoading ? (
        <div className="grid place-items-center rounded-3xl border bg-card py-16"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>
      ) : missions.data?.rows.length ? (
        <div className="space-y-4">
          {missions.data.rows.map((m, i) => (
            <MissionCard
              key={m.id}
              mission={m}
              index={i}
              actions={
                <>
                  <Button size="sm" variant="soft" onClick={() => void sendSms(m.id)} disabled={smsBusy === m.id}>{smsBusy === m.id ? <Loader2 className="animate-spin" /> : <Send />} {m.sms_sent_at ? "پیامک دوباره" : "ارسال پیامک"}</Button>
                  <Button size="sm" variant="ghost" className="text-destructive" onClick={() => void remove(m.id)} aria-label="حذف ماموریت"><Trash2 /></Button>
                </>
              }
            />
          ))}
          <div className="flex gap-2"><Button variant="outline" disabled={!cursors.length} onClick={() => setCursors((c) => c.slice(0, -1))}>صفحهٔ قبل</Button><Button variant="outline" disabled={!missions.data.next} onClick={() => { const next = missions.data?.next; if (next) setCursors((c) => [...c, next]); }}>صفحهٔ بعد</Button></div>
        </div>
      ) : (
        <EmptyState icon={CalendarClock} title="برای این روز برنامه‌ای ثبت نشده" text="از «چینش هوشمند» سرویس صبح و عصر را بسازید یا یک ماموریت جداگانه ثبت کنید." action={<Button variant="hero" onClick={() => setOpen(true)}><Plus /> ثبت ماموریت</Button>} />
      )}
      <NewMissionDialog open={open} onOpenChange={setOpen} days={days} defaultDate={date} onStandbySaved={async (d) => { selectDay(d); setTab("standby"); setOpen(false); await refresh(); }} onSaved={async (d) => { selectDay(d); setTab("mission"); await refresh(); }} />
    </div>
  );
}

function smsResultText(r: { sent: number; queued: number; failed: number; noPhone: number; configured: boolean }) {
  if (r.sent + r.queued + r.failed === 0) return "شمارهٔ موبایل معتبری برای ارسال پیامک ثبت نشده است";
  return r.configured
    ? `پیامک: ${toFaDigits(r.sent)} ارسال شد${r.failed ? `، ${toFaDigits(r.failed)} ناموفق` : ""}`
    : `${toFaDigits(r.queued)} پیامک ساخته شد؛ پس از راه‌اندازی سامانهٔ پیامکی ارسال می‌شود`;
}

function NewMissionDialog({ open, onOpenChange, days, defaultDate, onSaved, onStandbySaved }: { open: boolean; onOpenChange: (v: boolean) => void; days: string[]; defaultDate: string; onSaved: (date: string) => Promise<void>; onStandbySaved: (date: string) => Promise<void> }) {
  const { data: drivers } = useSuspenseQuery(driversQuery);
  const { data: employees } = useSuspenseQuery(employeesQuery);
  const { data: settings } = useSuspenseQuery(settingsQuery);
  const saveFn = useServerFn(saveMissions);
  const smsFn = useServerFn(sendMissionSms);
  const activeDrivers = drivers.filter((d) => d.profile.is_active);
  const activeEmployees = employees.filter((e) => e.profile.is_active);
  const [date, setDate] = useState(defaultDate);
  const [kind, setKind] = useState("mission");
  useEffect(() => { if (open) setDate(defaultDate); }, [open, defaultDate]);
  const [driverId, setDriverId] = useState("");
  const [time, setTime] = useState("08:00");
  const [origin, setOrigin] = useState("");
  const [destination, setDestination] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [extra, setExtra] = useState("");
  const [notes, setNotes] = useState("");
  const [autoSms, setAutoSms] = useState(settings?.sms_auto_send ?? true);
  const [busy, setBusy] = useState(false);
  const workplace = settings?.workplace_name ?? "محل کار";

  function toggle(id: string) {
    const n = new Set(picked);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    setPicked(n);
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const d = activeDrivers.find((x) => x.id === driverId);
    if (!d) return void toast.error("راننده را انتخاب کنید");
    if (!origin.trim() || !destination.trim()) return void toast.error("مبدا و مقصد را بنویسید");
    const extras = extra.split(/[\n،,]/).map((x) => x.trim()).filter(Boolean);
    const stops = [
      ...activeEmployees.filter((x) => picked.has(x.id)).map((x) => ({ employeeId: x.id, passengerName: x.profile.full_name, passengerPhone: x.profile.phone, address: x.home_address, lat: x.home_lat, lng: x.home_lng, eta: null })),
      ...extras.map((name) => ({ employeeId: null, passengerName: name.slice(0, 120), passengerPhone: null, address: null, lat: null, lng: null, eta: null })),
    ];
    if (!stops.length) return void toast.error("دست‌کم یک مسافر انتخاب کنید یا نامش را بنویسید");
    if (d.vehicle && stops.length > d.vehicle.capacity) return void toast.error(`ظرفیت خودروی این راننده ${toFaDigits(d.vehicle.capacity)} نفر است`);
    setBusy(true);
    try {
      const { ids } = await saveFn({
        data: {
          date,
          kind: "mission",
          replacePlan: false,
          missions: [{
            driverId: d.id,
            vehicleId: d.vehicle?.id ?? null,
            driverName: d.profile.full_name,
            driverPhone: d.profile.phone,
            vehicleLabel: d.vehicle ? `${d.vehicle.model} - ${d.vehicle.plate_number}` : null,
            departureTime: time,
            originLabel: origin.trim(),
            destinationLabel: destination.trim(),
            notes: notes.trim() || null,
            stops,
          }],
        },
      });
      toast.success("ماموریت ثبت شد");
      if (autoSms) toast.message(smsResultText(await smsFn({ data: { missionIds: ids } })));
      await onSaved(date);
      setPicked(new Set());
      setExtra("");
      setNotes("");
      onOpenChange(false);
    } catch (err) {
      toast.error(readError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent dir="rtl" className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader className="text-right sm:text-right">
          <DialogTitle>{kind === "standby" ? "ثبت در اختیار راننده" : "ثبت ماموریت راننده"}</DialogTitle>
          <DialogDescription>{kind === "standby" ? "سابقهٔ در اختیار" : "اطلاعات ماموریت راننده"}</DialogDescription>
        </DialogHeader>
        <div className="space-y-2"><Label htmlFor="record-kind">نوع ثبت</Label><select id="record-kind" value={kind} onChange={(e) => setKind(e.target.value)} className={selectCls}><option value="mission">ماموریت</option><option value="standby">در اختیار</option></select></div>
        {kind === "standby" ? <StandbyForm key={defaultDate} drivers={drivers} defaultDate={defaultDate} onSaved={onStandbySaved} /> : <form onSubmit={onSubmit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-2">
              <Label htmlFor="ms-driver">راننده</Label>
              <select id="ms-driver" value={driverId} onChange={(e) => setDriverId(e.target.value)} className={selectCls}>
                <option value="">انتخاب کنید…</option>
                {activeDrivers.map((d) => <option key={d.id} value={d.id}>{d.profile.full_name}{d.vehicle ? ` — ${d.vehicle.model}` : ""}</option>)}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="ms-date">روز</Label>
              <Input id="ms-date" type="date" dir="ltr" value={date} onChange={(e) => setDate(e.target.value)} required />
            </div>
            <div className="space-y-2"><Label htmlFor="ms-time">ساعت حرکت</Label><Input id="ms-time" type="time" dir="ltr" value={time} onChange={(e) => setTime(e.target.value)} className="h-11 rounded-xl" required /></div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Place id="ms-origin" label="مبدا" value={origin} onChange={setOrigin} workplace={workplace} />
            <Place id="ms-dest" label="مقصد" value={destination} onChange={setDestination} workplace={workplace} />
          </div>
          <div className="space-y-2">
            <Label>مسافران ({toFaDigits(picked.size)} نفر انتخاب شده)</Label>
            <div className="grid max-h-44 gap-1 overflow-y-auto rounded-xl border p-2 sm:grid-cols-2">
              {activeEmployees.length ? activeEmployees.map((e) => (
                <label key={e.id} className={cn("flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-sm transition", picked.has(e.id) ? "bg-accent font-bold" : "hover:bg-muted")}>
                  <input type="checkbox" checked={picked.has(e.id)} onChange={() => toggle(e.id)} className="h-4 w-4 accent-[var(--primary)]" />
                  <span className="truncate">{e.profile.full_name}</span>
                </label>
              )) : <span className="px-3 py-2 text-sm text-muted-foreground">کارمند فعالی ثبت نشده است.</span>}
            </div>
            <Input value={extra} onChange={(e) => setExtra(e.target.value)} placeholder="نام مسافران دیگر (با ، جدا کنید)" className="h-11 rounded-xl" />
          </div>
          <div className="space-y-2"><Label htmlFor="ms-notes">توضیحات (اختیاری)</Label><Textarea id="ms-notes" rows={2} maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} className="rounded-xl" /></div>
          <label className="flex cursor-pointer items-center gap-2 text-sm">
            <input type="checkbox" checked={autoSms} onChange={(e) => setAutoSms(e.target.checked)} className="h-4 w-4 accent-[var(--primary)]" /> پیامک راننده بلافاصله پس از ثبت ساخته و ارسال شود
          </label>
          <Button type="submit" variant="hero" size="lg" className="w-full" disabled={busy}>{busy ? <Loader2 className="animate-spin" /> : <Plus />} ثبت ماموریت</Button>
        </form>}
      </DialogContent>
    </Dialog>
  );
}

function Place({ id, label, value, onChange, workplace }: { id: string; label: string; value: string; onChange: (v: string) => void; workplace: string }) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <Label htmlFor={id}>{label}</Label>
        <button type="button" onClick={() => onChange(workplace)} className="inline-flex items-center gap-1 text-xs font-bold text-primary hover:underline"><Factory className="h-3.5 w-3.5" /> محل کار</button>
      </div>
      <Input id={id} value={value} maxLength={300} onChange={(e) => onChange(e.target.value)} className="h-11 rounded-xl" required />
    </div>
  );
}
