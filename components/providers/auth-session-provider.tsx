"use client";

import { usePathname } from "next/navigation";
import { SessionProvider } from "next-auth/react";

type AuthSessionProviderProps = {
  children: React.ReactNode;
  extras?: React.ReactNode;
};

export function AuthSessionProvider({ children, extras }: AuthSessionProviderProps) {
  const pathname = usePathname();
  if (pathname === "/housing/map") return children;
  return <SessionProvider>{children}{extras}</SessionProvider>;
}
