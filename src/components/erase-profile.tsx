"use client";

import { useRef, useState } from "react";
import { Trash2 } from "lucide-react";
import { eraseDataAction } from "@/app/actions";

type Item = { id: string; label: string };

export function EraseProfile({ items, hasProfile }: { items: Item[]; hasProfile: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [profile, setProfile] = useState(hasProfile);
  const [all, setAll] = useState(true);
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const summary = [profile && "profile", all ? "all resumes" : picked.length ? `${picked.length} selected resume${picked.length === 1 ? "" : "s"}` : ""].filter(Boolean).join(" and ");

  function open() {
    setProfile(hasProfile);
    setAll(true);
    setPicked([]);
    setError("");
    dialog.current?.showModal();
  }

  async function remove(data: FormData) {
    if (!summary || busy) return;
    setBusy(true);
    try {
      const result = await eraseDataAction(data);
      if (result.ok) {
        window.location.replace("/profile?erased=1");
        return;
      }
      setError(result.error);
    } catch {
      setError("Could not confirm deletion. Refresh to see what remains.");
    }
    setBusy(false);
  }

  return (
    <section className="flex flex-wrap items-center justify-between gap-4 border-t border-line pt-6">
      <div><h2 className="font-semibold">Delete profile and resumes</h2>
        <p className="mt-1 text-sm text-muted">Choose which data to remove. Your account stays open.</p></div>
      <button type="button" onClick={open} className="btn-ghost text-danger"><Trash2 size={15} /> Choose what to delete</button>
      <dialog ref={dialog} aria-labelledby="erase-title" onCancel={e => { if (busy) e.preventDefault(); }}
        className="m-auto max-h-[92dvh] w-[min(500px,94vw)] overflow-y-auto rounded-2xl border border-line bg-surface p-6 text-fg shadow-xl backdrop:bg-black/40">
        <form action={remove} className="space-y-5">
          <h2 id="erase-title" className="text-xl font-semibold">What do you want to delete?</h2>
          <fieldset disabled={busy} className="space-y-4">
            {hasProfile && <label className="flex cursor-pointer gap-3">
              <input className="mt-1 self-start" type="checkbox" name="profile" checked={profile} onChange={e => setProfile(e.target.checked)} />
              <span><strong>Delete profile</strong><span className="mt-1 block text-sm text-muted">Removes your contact details, experience, skills, education and saved answers. Pauses pending approvals.</span></span>
            </label>}
            <label className="flex cursor-pointer gap-3">
              <input className="mt-1 self-start" type="checkbox" name="all" checked={all} onChange={e => { setAll(e.target.checked); setPicked([]); }} />
              <span><strong>Delete all resumes</strong><span className="mt-1 block text-sm text-muted">Removes your manual draft, generated resumes and all PDF versions. Uncheck to keep them or choose individual jobs.</span></span>
            </label>
            {!all && items.length > 0 && <div className="max-h-48 space-y-3 overflow-auto rounded-lg border border-line p-3">
              {items.map(item => <label key={item.id} className="flex cursor-pointer gap-2 text-sm">
                <input type="checkbox" name="resumeId" value={item.id} checked={picked.includes(item.id)}
                  onChange={e => setPicked(e.target.checked ? [...picked, item.id] : picked.filter(id => id !== item.id))} />
                {item.label}
              </label>)}
            </div>}
          </fieldset>
          <p className="text-sm text-muted">This cannot be undone. Application history, form responses and screenshots stay. Copies already sent or downloaded are unaffected.</p>
          {error && <p role="alert" className="text-sm text-danger">{error}</p>}
          <input type="hidden" name="confirm" value="delete" />
          <div className="flex flex-wrap gap-3">
            <button type="button" className="btn-ghost" disabled={busy} onClick={() => dialog.current?.close()}>Cancel</button>
            <button type="submit" className="rounded-lg bg-red-700 px-4 py-2 text-sm font-medium text-white disabled:opacity-50" disabled={busy || !summary}>
              {busy ? "Deleting…" : summary ? `Delete ${summary}` : "Delete selected"}
            </button>
          </div>
        </form>
      </dialog>
    </section>
  );
}
