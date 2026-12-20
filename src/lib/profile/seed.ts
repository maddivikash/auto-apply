import { Settings, type Profile } from "./types";
import { getSettings, listApplications, saveSettings } from "../store";
import { withProfileFallback } from "../apply/answers";
import { refreshOpenWithBank } from "../apply/learn";
import { rerenderOpenResumes } from "../scrub-sample-phone";

/** Fill the Answers page blanks from the profile, then bring every open application up to date. */
export async function seedAnswersFromProfile(userId: string, profile: Profile, email: string | null) {
  const current = Settings.parse((await getSettings(userId)) ?? {});
  // Replace the built-in example identity when the person supplies their real profile.
  if (/@example\.(com|net|org)$/i.test(current.email) && profile.email && !/@example\.(com|net|org)$/i.test(profile.email)) {
    await rerenderOpenResumes(userId, await listApplications(userId), profile, current.resumeTemplate);
    current.email = profile.email;
    if (current.firstName.toLowerCase() === "john" && current.lastName.toLowerCase() === "doe" && profile.name.toLowerCase() !== "john doe") {
      const [first, ...last] = profile.name.trim().split(/\s+/);
      current.firstName = first;
      current.lastName = last.join(" ");
    }
  }
  const seeded = withProfileFallback(current, profile, email);
  await saveSettings(userId, seeded);
  await refreshOpenWithBank(userId, seeded);
}
