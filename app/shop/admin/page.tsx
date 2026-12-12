import { redirect } from "next/navigation";

export default function ShopAdminRedirect() {
  redirect("/shop/manage/connections");
}
