import { useEffect, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Check, Loader2, LockKeyhole, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { meQuery, standbyHistoryQuery, type DriverWithRefs, type StandbyRecord } from "@/lib/queries";
import { cancelStandby, submitStandby } from "@/lib/standby.functions";
import { canCancelStandby, type HistoryFilter } from "@/lib/history";
import { formatJalali, toFaDigits } from "@/lib/fa";
import { readError } from "@/lib/errors";

export function StandbyForm({ drivers, defaultDate, onSaved }: { drivers: DriverWithRefs[]; defaultDate: string; onSaved: (date: string) => Promise<void> }) {
  const [driverId, setDriverId] = useState("");
  const [date, setDate] = useState(defaultDate);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = useServerFn(submitStandby);
  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await submit({ data: { driverId, date, notes } });
      await onSaved(date);
      toast.success("در اختیار ثبت شد؛ تا پایان شمارش می‌توانید لغو کنید");
    } catch (error) { toast.error(readError(error)); }
    finally { setBusy(false); }
  }
  return <form onSubmit={save} className="space-y-4">
    <div className="space-y-2"><Label htmlFor="standby-driver">راننده</Label><select id="standby-driver" required value={driverId} onChange={(e) => setDriverId(e.target.value)} className="h-11 w-full rounded-lg border border-input bg-background px-3 text-sm"><option value="">انتخاب کنید…</option>{drivers.filter((d) => d.profile.is_active).map((d) => <option key={d.id} value={d.id}>{d.profile.full_name}</option>)}</select></div>
    <div className="space-y-2"><Label htmlFor="standby-date">تاریخ در اختیار</Label><Input id="standby-date" type="date" dir="ltr" required value={date} onChange={(e) => setDate(e.target.value)} /><p className="text-xs text-muted-foreground">{date ? formatJalali(`${date}T12:00:00Z`) : ""}</p></div>
    <div className="space-y-2"><Label htmlFor="standby-notes">توضیحات</Label><Textarea id="standby-notes" maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
    <p className="text-sm text-muted-foreground">مهلت لغو: ۱۵ ثانیه؛ پس از آن حذف و ویرایش ممکن نیست.</p>
    <Button type="submit" variant="hero" className="w-full" disabled={busy}>{busy ? <Loader2 className="animate-spin" /> : <Check />} ثبت در اختیار</Button>
  </form>;
}

export function StandbyRow({ row }: { row: StandbyRecord }) {
  const [now, setNow] = useState(Date.now());
  const [busy, setBusy] = useState(false);
  const me = useQuery(meQuery);
  const client = useQueryClient();
  const cancel = useServerFn(cancelStandby);
  const pending = canCancelStandby(row.finalizes_at, now);
  useEffect(() => {
    if (!pending) return;
    const timer = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(timer);
  }, [pending]);
  async function stop() {
    setBusy(true);
    try {
      await cancel({ data: { id: row.id } });
      await client.invalidateQueries({ queryKey: ["standby-history"] });
      toast.success("ثبت در اختیار لغو شد");
    } catch (error) { toast.error(readError(error)); setNow(Date.now()); }
    finally { setBusy(false); }
  }
  return <article className="flex flex-wrap items-center justify-between gap-4 rounded-lg border bg-card p-4">
    <div className="min-w-0 space-y-1"><h3 className="font-bold">{row.driver_name}</h3><p className="text-sm text-muted-foreground">{formatJalali(`${row.duty_date}T12:00:00Z`)}{row.vehicle_label ? ` · ${toFaDigits(row.vehicle_label)}` : ""}</p>{row.notes ? <p className="break-words text-sm">{row.notes}</p> : null}</div>
    {pending ? <div className="flex items-center gap-3"><span className="min-w-16 text-sm tabular-nums" role="status">{toFaDigits(Math.max(0, Math.ceil((Date.parse(row.finalizes_at) - now) / 1000)))} ثانیه</span>{me.data?.id === row.created_by ? <Button variant="destructive" size="sm" disabled={busy} onClick={() => void stop()}><X /> لغو ثبت</Button> : null}</div> : <span className="flex items-center gap-1 text-xs text-muted-foreground"><LockKeyhole className="h-4 w-4" /> ثبت نهایی</span>}
  </article>;
}

export function StandbyHistory({ filter, previous, next }: { filter: HistoryFilter; previous: (() => void) | null; next: (cursor: { date: string; id: string }) => void }) {
  const records = useQuery(standbyHistoryQuery(filter));
  if (records.isLoading) return <Loader2 className="mx-auto animate-spin text-primary" />;
  if (records.error) return <p role="alert" className="text-destructive">{readError(records.error)}</p>;
  return <div className="space-y-4">{records.data?.rows.length ? records.data.rows.map((row) => <StandbyRow key={row.id} row={row} />) : <p className="py-12 text-center text-muted-foreground">در این بازه سابقهٔ در اختیار ثبت نشده است.</p>}<div className="flex gap-2"><Button variant="outline" disabled={!previous} onClick={() => previous?.()}>صفحهٔ قبل</Button><Button variant="outline" disabled={!records.data?.next} onClick={() => { if (records.data?.next) next(records.data.next); }}>صفحهٔ بعد</Button></div></div>;
}