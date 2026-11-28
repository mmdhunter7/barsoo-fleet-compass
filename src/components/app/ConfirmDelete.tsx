import { useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { deletePerson } from "@/lib/users.functions";
import { readError } from "@/lib/errors";

/** Small trash button that asks before running `onConfirm`. */
export function ConfirmDelete({ title, description, onConfirm, label = "حذف", children }: { title: string; description: ReactNode; onConfirm: () => Promise<void> | void; label?: string; children?: ReactNode }) {
  const [busy, setBusy] = useState(false);
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        {children ?? (
          <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0 text-destructive hover:bg-destructive/10 hover:text-destructive" aria-label={label} disabled={busy}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
          </Button>
        )}
      </AlertDialogTrigger>
      <AlertDialogContent dir="rtl">
        <AlertDialogHeader className="text-right sm:text-right">
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription className="leading-7">{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="gap-2">
          <AlertDialogCancel>انصراف</AlertDialogCancel>
          <AlertDialogAction
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            onClick={async () => {
              setBusy(true);
              try {
                await onConfirm();
              } finally {
                setBusy(false);
              }
            }}
          >
            {label}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** Permanently deletes a driver or employee (and their sign-in account) after confirmation. */
export function DeletePersonButton({ id, name, kind }: { id: string; name: string; kind: "driver" | "employee" }) {
  const queryClient = useQueryClient();
  const run = useServerFn(deletePerson);
  return (
    <ConfirmDelete
      title={kind === "driver" ? "حذف راننده؟" : "حذف کارمند؟"}
      description={
        kind === "driver"
          ? `«${name}» و حساب ورودش برای همیشه حذف می‌شود؛ ماموریت‌ها، پاداش و جریمه و پیام‌های او هم پاک می‌شوند. اگر فقط موقتاً نباید کار کند، او را غیرفعال کنید.`
          : `«${name}» و حساب ورودش برای همیشه حذف می‌شود و از برنامهٔ سرویس‌ها بیرون می‌رود؛ پاداش و جریمه و پیام‌های او هم پاک می‌شوند.`
      }
      onConfirm={async () => {
        try {
          await run({ data: { id } });
          await Promise.all(["drivers", "employees", "missions", "ride-restrictions", "rewards", "messages"].map((k) => queryClient.invalidateQueries({ queryKey: [k] })));
          toast.success(kind === "driver" ? "راننده حذف شد" : "کارمند حذف شد");
        } catch (err) {
          toast.error(readError(err));
        }
      }}
    />
  );
}
