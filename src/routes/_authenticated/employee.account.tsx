import { createFileRoute } from "@tanstack/react-router";
import { AccountPage } from "@/components/app/AccountPage";

export const Route = createFileRoute("/_authenticated/employee/account")({
  head: () => ({ meta: [{ title: "حساب کاربری | برسو" }] }),
  component: AccountPage,
});
