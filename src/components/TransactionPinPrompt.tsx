"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { fetchWithTimeout } from "./fetchWithTimeout";

/**
 * Transaction PIN confirmation for every payment. Existing users
 * without a PIN set one here before their first payment; after
 * that they enter it each time. Server verifies (lockout after
 * 5 wrong tries) — this dialog only collects it.
 * guestOk: seller-storefront guests (no Digit Socialz account)
 * proceed without a PIN; signed-in users are still gated.
 */
export default function TransactionPinPrompt({ open, title, guestOk = false, onPin, onClose }: {
  open: boolean; title: string; guestOk?: boolean;
  onPin: (pin: string | null) => void; onClose: () => void;
}) {
  const [state, setState] = useState<"loading" | "set" | "enter" | "setup">("loading");
  const [pin, setPin] = useState("");
  const [confirm, setConfirm] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setPin(""); setConfirm(""); setErr(""); setState("loading");
    fetchWithTimeout("/api/account/pin", { cache: "no-store" })
      .then(async (r) => {
        if (r.status === 401 && guestOk) { onPin(null); return; }
        const j = await r.json().catch(() => ({}));
        if (j.setupPending) setState("setup");
        else setState(j.set ? "enter" : "set");
      })
      .catch(() => setErr("Could not check your PIN. Check connection and try again."));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  useEffect(() => { if (open && state !== "loading") inputRef.current?.focus(); }, [open, state]);
  if (!open) return null;

  async function submit() {
    if (busy) return;
    if (!/^\d{4}$/.test(pin)) { setErr("Enter exactly 4 digits."); return; }
    if (state === "set") {
      if (pin !== confirm) { setErr("PINs do not match. Enter the same 4 digits twice."); return; }
      setBusy(true); setErr("");
      try {
        const r = await fetchWithTimeout("/api/account/pin", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "set", pin }),
        });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) { setErr(j.error || "Could not set your PIN."); return; }
        onPin(pin);
      } catch { setErr("Network problem. Please try again."); }
      finally { setBusy(false); }
      return;
    }
    onPin(pin);
  }
  const digits = (v: string) => v.replace(/\D/g, "").slice(0, 4);
  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center bg-overlay/70 p-3 sm:items-center" role="dialog" aria-modal="true" aria-label="Transaction PIN">
      <div className="card w-full max-w-sm p-5">
        <h2 className="text-lg font-extrabold">
          {state === "set" ? "Set your transaction PIN" : "Enter transaction PIN"}
        </h2>
        <p className="mt-1 text-sm leading-relaxed text-muted">
          {state === "set"
            ? "Choose a 4-digit PIN. You will enter it every time you pay for anything on Digit Socialz. Never share it — we will never ask for it on WhatsApp."
            : `${title} — enter your 4-digit PIN to confirm. Nothing is charged if the PIN is wrong.`}
        </p>
        {state === "loading" && <p className="mt-4 text-sm text-muted">Checking…</p>}
        {state === "setup" && (
          <p role="alert" className="mt-4 text-sm font-semibold text-pending">
            Transaction PIN is being set up. Please try again shortly — nothing was charged.
          </p>
        )}
        {(state === "enter" || state === "set") && (
          <>
            <label className="mt-4 block text-sm font-bold">
              {state === "set" ? "New 4-digit PIN" : "4-digit PIN"}
              <input ref={inputRef} value={pin} onChange={(e) => setPin(digits(e.target.value))}
                type="password" inputMode="numeric" autoComplete="off" placeholder="••••"
                className="input mt-1 text-center text-2xl tracking-[0.6em]"
                onKeyDown={(e) => { if (e.key === "Enter") submit(); }} />
            </label>
            {state === "set" && (
              <label className="mt-3 block text-sm font-bold">Confirm PIN
                <input value={confirm} onChange={(e) => setConfirm(digits(e.target.value))}
                  type="password" inputMode="numeric" autoComplete="off" placeholder="••••"
                  className="input mt-1 text-center text-2xl tracking-[0.6em]"
                  onKeyDown={(e) => { if (e.key === "Enter") submit(); }} />
              </label>
            )}
          </>
        )}
        {err && <p role="alert" className="mt-3 text-sm font-semibold text-error">{err}</p>}
        <button onClick={submit} disabled={busy || state === "loading" || state === "setup" || pin.length !== 4}
          className="btn-primary mt-5 min-h-12 w-full disabled:opacity-50">
          {busy ? "Setting PIN…" : state === "set" ? "Set PIN and continue" : "Confirm payment"}
        </button>
        <button onClick={onClose} disabled={busy} className="btn-ghost mt-2 min-h-11 w-full text-sm">Cancel — do not pay</button>
        {state === "enter" && (
          <p className="mt-3 text-center text-xs text-muted">
            Forgot PIN? <Link href="/account/profile#transaction-pin" className="font-bold text-accent underline">Reset it with your account password</Link>
          </p>
        )}
      </div>
    </div>
  );
}
