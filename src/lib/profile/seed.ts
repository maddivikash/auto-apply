import { Settings, type Profile } from "./types";
import { getSettings, saveSettings } from "../store";
import { withProfileFallback } from "../apply/answers";
import { refreshOpenWithBank } from "../apply/learn";

/** Fill the Answers page blanks from the profile, then bring every open application up to date. */
export async function seedAnswersFromProfile(userId: string, profile: Profile, email: string | null) {
  const current = Settings.parse((await getSettings(userId)) ?? {});
  const seeded = withProfileFallback(current, profile, email);
  await saveSettings(userId, seeded);
  await refreshOpenWithBank(userId, seeded);
}
