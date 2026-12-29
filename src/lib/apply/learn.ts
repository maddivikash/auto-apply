import { singleJobCountry } from "../defaults";
import { listApplications, saveAnsweredApplication, type Application } from "../store";
import type { Settings } from "../profile/types";
import { sampleContact } from "./attempts";
import { ANSWERS_MATTER, realEmail, refreshAnswers } from "./answers";
import { getBank, recordAnswers, saveBank, type AnswerBank } from "./bank";

/**
 * After the user answers questions on one application: bank those answers, then fill the same
 * questions on every other open application straight away.
 */
export async function learnAnswers(userId: string, app: Application, settings: Settings): Promise<AnswerBank> {
  const bank = await getBank(userId);
  if (recordAnswers(bank, app)) await saveBank(userId, bank);
  const country = singleJobCountry(app.job?.location);
  if (country) await refreshOpenWithBank(userId, settings, bank, app.id, country);
  return bank;
}

/** Re-derive answers on open applications from settings and the bank (optionally skipping one already saved). */
export async function refreshOpenWithBank(userId: string, settings: Settings, bank?: AnswerBank, skipId?: string, country?: string) {
  const b = bank ?? (await getBank(userId));
  const apps = (await listApplications(userId)).filter((a) => ANSWERS_MATTER(a) && a.id !== skipId &&
    (!country || singleJobCountry(a.job?.location) === country));
  await Promise.all(apps.filter((a) => refreshAnswers(a, settings, b) ||
    (a.status === "ready" && a.autoAfterAnswers && realEmail(settings.email) && !sampleContact(a, settings.email) && !a.questions.some(q => q.required && q.needsHuman))).map((a) => saveAnsweredApplication(a)));
}
