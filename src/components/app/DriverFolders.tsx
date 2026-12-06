import { Folder, FolderOpen, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { DriverWithRefs } from "@/lib/queries";
import { useState } from "react";
import { Input } from "@/components/ui/input";

export function DriverFolders({ drivers, selected, onSelect }: { drivers: DriverWithRefs[]; selected: string | null; onSelect: (id: string | null) => void }) {
  const [search, setSearch] = useState("");
  const driver = drivers.find((d) => d.id === selected);
  if (selected) return <div className="mb-5 flex items-center gap-3 border-b pb-4"><Button variant="outline" size="sm" onClick={() => onSelect(null)}><ArrowRight className="h-4 w-4" /> همهٔ پوشه‌ها</Button><FolderOpen className="h-5 w-5 text-primary" /><h2 className="font-bold">{driver?.profile.full_name ?? "سوابق راننده"}</h2></div>;
  const filtered = drivers.filter((d) => d.profile.full_name.includes(search.trim()));
  return <><Input aria-label="جستجوی پوشه راننده" placeholder="جستجوی نام راننده…" value={search} onChange={(e) => setSearch(e.target.value)} className="mb-4 max-w-sm" /><div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">{filtered.map((d) => <Button key={d.id} variant="outline" className="h-auto min-h-20 justify-start gap-3 whitespace-normal rounded-lg p-4 text-right" onClick={() => onSelect(d.id)}><Folder className="h-6 w-6 shrink-0 fill-primary/10 text-primary" /><span className="min-w-0 break-words">{d.profile.full_name}</span></Button>)}</div>{!filtered.length ? <p className="text-muted-foreground">راننده‌ای پیدا نشد.</p> : null}</>;
}