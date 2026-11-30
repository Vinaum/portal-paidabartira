import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Suspense } from "react";

import { AppFrame } from "@/components/layout/app-frame";
import { MemberHeader } from "@/components/layout/member-header";
import { requireAdminAccess } from "@/lib/auth/session";

export const metadata: Metadata = { robots: { index: false } };

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <Suspense fallback={<p className="p-6">Carregando…</p>}>
      <AdminGate>{children}</AdminGate>
    </Suspense>
  );
}

/** Exige ao menos uma permissão administrativa. Cada seção confere a sua. */
async function AdminGate({ children }: { children: ReactNode }) {
  const member = await requireAdminAccess();
  return (
    <AppFrame header={<MemberHeader member={member} area="admin" />}>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 lg:px-10 lg:py-10">{children}</main>
    </AppFrame>
  );
}
