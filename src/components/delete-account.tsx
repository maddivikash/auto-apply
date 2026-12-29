"use client";
import { useRef, useState } from "react";
import { deleteAccount } from "@/app/delete-account";

export function DeleteAccount({ uid }: { uid: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function confirmDeletion() {
    if (busy) return;
    setBusy(true);
    const message = await deleteAccount(uid, "delete-account").catch(() => "Could not confirm deletion. Refresh and try again.");
    if (message) { setBusy(false); setError(message); return; }
    try {
      localStorage.removeItem("runner-prompt:" + uid);
      sessionStorage.removeItem("resume-welcome:" + uid);
    } catch {}
    window.location.replace("/sign-in");
  }
  return <section id="account" className="panel-pad">
    <h2 className="font-semibold">Delete account</h2>
    <p className="my-3 text-sm text-muted">Permanently remove your sign-in, profile and applications.</p>
    <button className="btn-ghost text-danger" onClick={() => ref.current?.showModal()}>Delete account</button>
    <dialog className="m-auto w-[92%] max-w-md rounded-2xl bg-white p-6 backdrop:bg-black/40" ref={ref}
      aria-labelledby="delete-heading" onCancel={e => { if (busy) e.preventDefault(); }}>
      <h2 id="delete-heading" className="text-lg font-semibold">Permanently delete your account?</h2>
      <p className="my-4 text-sm leading-6">This deletes your sign-in, profile, resumes, saved answers, applications, screenshots, notifications and connected access keys. It cannot be undone. Applications sent to employers and files on your computer remain. We retain a protected fingerprint of your verified email to prevent repeat referral rewards.</p>
      {error && <p role="alert" className="mb-4 text-sm text-danger">{error}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <button className="btn-ghost" disabled={busy} onClick={() => ref.current?.close()}>Cancel</button>
        <button className="rounded-lg bg-red-700 px-4 py-2 text-sm text-white" disabled={busy} onClick={confirmDeletion}>{busy ? "Deleting…" : "Permanently delete account"}</button>
      </div>
    </dialog>
  </section>;
}
