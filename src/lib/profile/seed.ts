import { Settings, type Profile } from "./types";
import { getSettings, listApplications, saveSettings } from "../store";
import { realEmail, sampleEmail, withProfileFallback } from "../apply/answers";
import { refreshOpenWithBank } from "../apply/learn";
import { rerenderOpenResumes } from "../scrub-sample-phone";

/** Fill the Answers page blanks from the profile, then bring every open application up to date. */
export async function seedAnswersFromProfile(userId: string, profile: Profile, email: string | null, previous?: Profile | null) {
  const current = Settings.parse((await getSettings(userId)) ?? {});
  // A real address replaces an old placeholder even when the Answers form was saved first.
  const correcting = sampleEmail(current.email) && realEmail(profile.email);
  const changed = previous && (["email","name","phone","location","linkedin","github","website"] as const)
    .some(key => previous[key] !== profile[key]);
  if (previous) {
    for (const key of ["email","phone","location","linkedin","github","website"] as const) {
      if (previous[key] !== profile[key] && profile[key].trim()) current[key] = profile[key].trim();
    }
  }
  if (correcting) current.email = profile.email.trim();
  if ((previous && previous.name !== profile.name) || (correcting && /^john doe$/i.test(current.firstName + " " + current.lastName))) {
    const [first, ...last] = profile.name.trim().split(/\s+/);
    current.firstName = first;
    current.lastName = last.join(" ");
  }
  const seeded = withProfileFallback(current, profile, email);
  if ((changed || correcting || sampleEmail(previous?.email)) && realEmail(seeded.email)) {
    await rerenderOpenResumes(userId, await listApplications(userId), profile, current.resumeTemplate);
  }
  await saveSettings(userId, seeded);
  await refreshOpenWithBank(userId, seeded);
}
