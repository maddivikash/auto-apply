import { ClerkProvider } from "@clerk/nextjs";

/** The production Clerk app is still named "My Application"; say Lazy Apply in its cards regardless. */
const CLERK_TEXT = {
  signIn: { start: { title: "Sign in to Lazy Apply", subtitle: "Welcome back. Pick up where you left off." } },
  signUp: { start: { title: "Create your Lazy Apply account", subtitle: "Start with the resume you already have." } }
};

export function ClerkShell({ children }: { children: React.ReactNode }) {
  if (process.env.NODE_ENV !== "production" && process.env.DEV_FAKE_USER) return children;
  return (
    <ClerkProvider signInUrl="/sign-in" signUpUrl="/sign-up" signInFallbackRedirectUrl="/dashboard" signUpFallbackRedirectUrl="/profile?welcome=1" localization={CLERK_TEXT}>
      {children}
    </ClerkProvider>
  );
}
