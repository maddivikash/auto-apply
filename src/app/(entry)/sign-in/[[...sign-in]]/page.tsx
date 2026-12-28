import { ClerkFailed, ClerkLoaded, ClerkLoading, SignIn } from "@clerk/nextjs";
import { AuthCardSkeleton } from "@/components/auth-card-skeleton";
import { AuthShell } from "@/components/auth-shell";
import { clerkAppearance } from "@/components/clerk-theme";
export default function Page() {
  const loading = <AuthCardSkeleton title="Sign in to Lazy Apply" />;
  return (
    <AuthShell title="Welcome back." body="Pick up where you left off: applications waiting for your Submit, questions waiting for your answers.">
      <ClerkLoading>{loading}</ClerkLoading>
      <ClerkFailed><AuthCardSkeleton title="Sign in to Lazy Apply" failed /></ClerkFailed>
      <ClerkLoaded>
        <SignIn fallback={loading} fallbackRedirectUrl="/dashboard" appearance={clerkAppearance} />
      </ClerkLoaded>
    </AuthShell>
  );
}
