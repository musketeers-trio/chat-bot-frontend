import { Providers } from "@/components/Providers";

// Everything except /embed: the signed-in app needs the session provider and seasonal extras.
export default function AppLayout({ children }: LayoutProps<"/">) {
  return <Providers>{children}</Providers>;
}
