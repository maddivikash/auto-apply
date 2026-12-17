"use server";
import { auth, clerkClient, currentUser } from "@clerk/nextjs/server";
import { eraseAccountData } from "@/lib/docs";

export async function deleteAccount(expectedId: string, confirmation: string) {
  const { userId, actor } = await auth();
  if (!userId || actor || userId !== expectedId || confirmation !== "delete-account") return "Sign in again to confirm your account.";
  const user = await currentUser();
  if (user?.id !== userId) return "Sign in again to confirm your account.";
  const emails = user.emailAddresses.filter(e => e.verification?.status === "verified").map(e => e.emailAddress);
  try {
    if (!await eraseAccountData(userId, emails)) return "An application is in progress. Wait for it to finish and try again.";
    await (await clerkClient()).users.deleteUser(userId);
    return null;
  } catch {
    return "Deletion was incomplete. Some data may already be gone. Retry to finish deleting the account.";
  }
}
