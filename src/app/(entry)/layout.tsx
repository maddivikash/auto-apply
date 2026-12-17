import { ClerkShell } from "@/components/clerk-shell";

// Keep the same initialized Clerk client when navigating from the landing page.
export default function EntryLayout({ children }: { children: React.ReactNode }) {
  return <ClerkShell>{children}</ClerkShell>;
}
