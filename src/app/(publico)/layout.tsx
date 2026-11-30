import { AppFrame } from "@/components/layout/app-frame";
import { PublicFooter } from "@/components/layout/public-chrome";
import { SiteHeader } from "@/components/layout/site-header";

export default function PublicLayout({ children }: LayoutProps<"/">) {
  return (
    <AppFrame header={<SiteHeader />}>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 lg:px-10 lg:py-10">{children}</main>
      <PublicFooter />
    </AppFrame>
  );
}
