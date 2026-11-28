import { createFileRoute } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { PageHeader } from "@/components/app/AppShell";
import { RewardsBoard } from "@/components/app/RewardsBoard";
import { meQuery, rewardsQuery } from "@/lib/queries";

export const Route = createFileRoute("/_authenticated/employee/rewards")({
  head: () => ({ meta: [{ title: "پاداش و جریمه | برسو" }] }),
  loader: ({ context }) => context.queryClient.ensureQueryData(rewardsQuery),
  component: Page,
});

function Page() {
  const { data: me } = useSuspenseQuery(meQuery);
  if (!me) return null;
  return (
    <div>
      <PageHeader title="پاداش و جریمه" description="پاداش‌های همکاران و جریمه‌های شخصی شما" />
      <RewardsBoard myId={me.id} />
    </div>
  );
}
