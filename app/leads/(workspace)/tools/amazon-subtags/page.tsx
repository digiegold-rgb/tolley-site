import { redirect } from "next/navigation";
import { shopToolDestination } from "@/lib/shop/management";

export default async function LegacyPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  redirect(shopToolDestination("amazon-subtags", await searchParams));
}
