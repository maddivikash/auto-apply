import { requireUserId } from "@/lib/auth";
import { getDoc, putDoc } from "@/lib/docs";
import { revalidatePath } from "next/cache";

async function update(form: FormData) {
  "use server";
  const uid = await requireUserId();
  await putDoc(`users/${uid}/reminder-preferences.json`, { disabled: form.get("action") !== "enable" });
  revalidatePath("/reminders");
}

export default async function Preferences() {
  const uid = await requireUserId();
  const disabled = (await getDoc<{disabled:boolean}>(`users/${uid}/reminder-preferences.json`))?.disabled;
  return <form action={update} className="space-y-4">
    <h1 className="text-xl font-semibold">Email reminders</h1>
    <p>{disabled ? "Reminders are off." : "You can turn off reminders for unfinished applications and account setup."} Submission confirmations and other status emails are separate.</p>
    <button className="btn-primary" name="action" value={disabled ? "enable" : "disable"}>{disabled ? "Allow reminders" : "Turn off reminders"}</button>
  </form>;
}
