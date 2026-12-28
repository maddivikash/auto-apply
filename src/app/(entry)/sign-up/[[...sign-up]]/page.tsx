import { ClerkFailed, ClerkLoaded, ClerkLoading, SignUp } from "@clerk/nextjs";
import { AuthCardSkeleton } from "@/components/auth-card-skeleton";
import { AuthShell } from "@/components/auth-shell";
import { clerkAppearance } from "@/components/clerk-theme";
export default function Page() {
  const loading = <AuthCardSkeleton title="Create your Lazy Apply account" />;
  return (
    <AuthShell title="Start with the resume you already have." body="Upload it once. It becomes your profile, the only source of facts for every tailored resume after that.">
      <ClerkLoading>{loading}</ClerkLoading>
      <ClerkFailed><AuthCardSkeleton title="Create your Lazy Apply account" failed /></ClerkFailed>
      <ClerkLoaded>
        <SignUp fallback={loading} fallbackRedirectUrl="/profile?welcome=1" appearance={clerkAppearance} />
      </ClerkLoaded>
    </AuthShell>
  );
}
