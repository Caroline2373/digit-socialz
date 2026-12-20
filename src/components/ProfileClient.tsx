"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import Avatar from "./Avatar";
import LogoutButton from "./LogoutButton";
import ThemeToggle from "./ThemeToggle";
import { fetchWithTimeout } from "./fetchWithTimeout";
import { useHeaderState } from "./HeaderBootstrap";
import { useToast } from "./Toast";
import {
  ChevronRightIcon,
  HeadsetIcon,
  ImageIcon,
  LockIcon,
  ReceiptIcon,
  ShieldIcon,
  TrashIcon,
  UploadIcon,
  UserIcon,
  WalletIcon,
} from "./icons";

/**
 * Private profile editor: picture, name/phone, password, appearance,
 * account links and log out. All saves go to /api/account/profile*
 * (session account only); header state refreshes after each save so
 * the avatar/name update everywhere without a reload.
 */

async function compressToSquare(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas unavailable");
  const side = Math.min(bitmap.width, bitmap.height);
  ctx.drawImage(
    bitmap,
    (bitmap.width - side) / 2,
    (bitmap.height - side) / 2,
    side,
    side,
    0,
    0,
    size,
    size,
  );
  bitmap.close?.();
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("compress failed"))),
      "image/jpeg",
      0.85,
    ),
  );
}

export default function ProfileClient({
  initialName,
  initialPhone,
  email,
  initialAvatarUrl,
}: {
  initialName: string;
  initialPhone: string;
  email: string;
  initialAvatarUrl: string | null;
}) {
  const toast = useToast();
  const { refresh } = useHeaderState();
  const [name, setName] = useState(initialName);
  const [phone, setPhone] = useState(initialPhone);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(initialAvatarUrl);
  const [savingProfile, setSavingProfile] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);
  const [pinSet, setPinSet] = useState<boolean | null>(null);
  const [pinForm, setPinForm] = useState({ currentPin: "", pin: "", confirm: "", password: "" });
  const [pinMode, setPinMode] = useState<"change" | "reset">("change");
  const [savingPin, setSavingPin] = useState(false);
  useEffect(() => {
    fetchWithTimeout("/api/account/pin", { cache: "no-store" })
      .then((r) => r.json()).then((j) => setPinSet(Boolean(j.set))).catch(() => setPinSet(null));
  }, []);
  const savePin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{4}$/.test(pinForm.pin)) return toast.error("PIN must be exactly 4 digits.");
    if (pinForm.pin !== pinForm.confirm) return toast.error("PINs do not match.");
    setSavingPin(true);
    try {
      const body = pinSet === false
        ? { action: "set", pin: pinForm.pin }
        : pinMode === "reset"
          ? { action: "reset", password: pinForm.password, pin: pinForm.pin }
          : { action: "change", currentPin: pinForm.currentPin, pin: pinForm.pin };
      const res = await fetchWithTimeout("/api/account/pin", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      }, 15_000);
      const j = await res.json().catch(() => null);
      if (!res.ok) throw new Error(j?.error || "Could not update your PIN.");
      setPinSet(true);
      setPinForm({ currentPin: "", pin: "", confirm: "", password: "" });
      toast.success(j.message || "Transaction PIN updated.");
    } catch (err) { toast.error(err instanceof Error ? err.message : "Could not update your PIN."); }
    finally { setSavingPin(false); }
  };
  const fileRef = useRef<HTMLInputElement>(null);

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return toast.error("Enter your name.");
    setSavingProfile(true);
    try {
      const res = await fetchWithTimeout(
        "/api/account/profile",
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: name.trim(), phone: phone.trim() }),
        },
        15_000,
      );
      const j = await res.json().catch(() => null);
      if (!res.ok) throw new Error(j?.error || "Could not save your profile.");
      if (j?.user?.name) setName(j.user.name);
      if (typeof j?.user?.phone === "string") setPhone(j.user.phone);
      refresh();
      toast.success("Profile saved.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save your profile.");
    } finally {
      setSavingProfile(false);
    }
  };

  const onPickPicture = async (file: File | undefined) => {
    if (!file) return;
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) {
      toast.error("Picture must be a PNG, JPG or WebP image.");
      return;
    }
    setUploading(true);
    try {
      const blob = await compressToSquare(file).catch(() => file);
      const form = new FormData();
      form.append(
        "file",
        blob instanceof File ? blob : new File([blob], "avatar.jpg", { type: "image/jpeg" }),
      );
      const res = await fetchWithTimeout(
        "/api/account/profile/avatar",
        { method: "POST", body: form },
        30_000,
      );
      const j = await res.json().catch(() => null);
      if (!res.ok) throw new Error(j?.error || "Picture upload failed — please try again.");
      setAvatarUrl(j?.user?.avatarUrl ?? null);
      refresh();
      toast.success("Profile picture updated.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Picture upload failed — please try again.");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const removePicture = async () => {
    setUploading(true);
    try {
      const res = await fetchWithTimeout(
        "/api/account/profile/avatar",
        { method: "DELETE" },
        15_000,
      );
      const j = await res.json().catch(() => null);
      if (!res.ok) throw new Error(j?.error || "Could not remove your picture.");
      setAvatarUrl(null);
      refresh();
      toast.success("Profile picture removed.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not remove your picture.");
    } finally {
      setUploading(false);
    }
  };

  const savePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8)
      return toast.error("New password must be at least 8 characters.");
    if (newPassword !== confirmPassword)
      return toast.error("New passwords do not match. Type them again.");
    setSavingPassword(true);
    try {
      const res = await fetchWithTimeout(
        "/api/account/profile/password",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ currentPassword, newPassword }),
        },
        15_000,
      );
      const j = await res.json().catch(() => null);
      if (!res.ok) throw new Error(j?.error || "Could not change your password.");
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      toast.success("Password updated. Use it next time you log in.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not change your password.");
    } finally {
      setSavingPassword(false);
    }
  };

  const links = [
    { href: "/account/purchases", label: "My purchases", sub: "Orders and delivered logins", icon: ReceiptIcon },
    { href: "/account/wallet", label: "My wallet", sub: "Balance, top-ups and history", icon: WalletIcon },
    { href: "/account/support", label: "My support", sub: "Tickets and replies", icon: HeadsetIcon },
  ];

  return (
    <div className="space-y-5">
      {/* Picture + identity */}
      <section className="hero-card rounded-[24px] p-5 shadow-pop sm:p-6" aria-label="Profile picture">
        <div className="flex min-w-0 flex-wrap items-center gap-4">
          <Avatar name={name} email={email} avatarUrl={avatarUrl} className="h-20 w-20 text-3xl" />
          <div className="min-w-0 flex-1">
            <p className="truncate font-display text-lg font-extrabold tracking-tight text-cream">
              {name || "Your profile"}
            </p>
            <p className="truncate text-sm text-muted">{email}</p>
            <p className="mt-1 text-[13px] leading-relaxed text-muted">
              This picture and name show in the header, menu and your account.
            </p>
          </div>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="sr-only"
          aria-label="Choose a profile picture"
          onChange={(e) => void onPickPicture(e.target.files?.[0])}
        />
        <div className="mt-5 flex min-w-0 flex-wrap gap-2.5">
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileRef.current?.click()}
            className="btn-primary min-h-[52px] flex-1 basis-40 px-5"
          >
            {uploading ? <ImageIcon className="h-5 w-5" /> : <UploadIcon className="h-5 w-5" />}
            {uploading ? "Uploading…" : avatarUrl ? "Change picture" : "Add a picture"}
          </button>
          {avatarUrl && (
            <button
              type="button"
              disabled={uploading}
              onClick={() => void removePicture()}
              className="btn-secondary min-h-[52px] px-5"
            >
              <TrashIcon className="h-4 w-4" /> Remove
            </button>
          )}
        </div>
      </section>

      {/* Edit details */}
      <section className="card p-5 sm:p-6" aria-labelledby="profile-details-title">
        <h2 id="profile-details-title" className="flex items-center gap-2 font-display text-lg font-extrabold tracking-tight text-cream">
          <span className="icon-tile h-9 w-9"><UserIcon className="h-[18px] w-[18px]" /></span>
          Edit profile
        </h2>
        <form onSubmit={saveProfile} className="mt-5 space-y-4">
          <div>
            <label htmlFor="profile-name" className="label">Full name</label>
            <input
              id="profile-name"
              className="input mt-2"
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoComplete="name"
              maxLength={80}
              placeholder="Your name"
            />
          </div>
          <div>
            <label htmlFor="profile-email" className="label">Email address</label>
            <input id="profile-email" className="input mt-2 opacity-70" value={email} readOnly autoComplete="email" />
            <p className="field-hint mt-2">
              Your email is your account login and where deliveries are sent, so it cannot be changed here. Raise a support ticket if you need it changed.
            </p>
          </div>
          <div>
            <label htmlFor="profile-phone" className="label">Phone number <span className="font-medium text-muted">(optional)</span></label>
            <input
              id="profile-phone"
              className="input mt-2"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              autoComplete="tel"
              inputMode="tel"
              placeholder="0803 123 4567"
            />
          </div>
          <button type="submit" disabled={savingProfile} className="btn-primary min-h-[52px] w-full px-5 sm:w-auto sm:min-w-44">
            {savingProfile ? "Saving…" : "Save changes"}
          </button>
        </form>
      </section>

      {/* Password */}
      <section className="card p-5 sm:p-6" aria-labelledby="profile-password-title">
        <h2 id="profile-password-title" className="flex items-center gap-2 font-display text-lg font-extrabold tracking-tight text-cream">
          <span className="icon-tile h-9 w-9"><LockIcon className="h-[18px] w-[18px]" /></span>
          Update password
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          Enter your current password first, then choose a new one (at least 8 characters).
        </p>
        <form onSubmit={savePassword} className="mt-5 space-y-4">
          <div>
            <label htmlFor="profile-current-password" className="label">Current password</label>
            <input
              id="profile-current-password"
              type="password"
              className="input mt-2"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              autoComplete="current-password"
            />
          </div>
          <div>
            <label htmlFor="profile-new-password" className="label">New password</label>
            <input
              id="profile-new-password"
              type="password"
              className="input mt-2"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              autoComplete="new-password"
              minLength={8}
            />
          </div>
          <div>
            <label htmlFor="profile-confirm-password" className="label">Confirm new password</label>
            <input
              id="profile-confirm-password"
              type="password"
              className="input mt-2"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              autoComplete="new-password"
              minLength={8}
            />
          </div>
          <button type="submit" disabled={savingPassword} className="btn-primary min-h-[52px] w-full px-5 sm:w-auto sm:min-w-44">
            {savingPassword ? "Updating…" : "Update password"}
          </button>
        </form>
      </section>

      {/* Transaction PIN */}
      <section id="transaction-pin" className="card scroll-mt-28 p-5 sm:p-6" aria-labelledby="profile-pin-title">
        <h2 id="profile-pin-title" className="flex items-center gap-2 font-display text-lg font-extrabold tracking-tight text-cream">
          <span className="icon-tile h-9 w-9"><ShieldIcon className="h-[18px] w-[18px]" /></span>
          Transaction PIN
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          {pinSet === false
            ? "Set your 4-digit PIN now. You will enter it every time you pay for anything."
            : "Your 4-digit PIN confirms every payment. Change it with your current PIN, or reset it with your account password if you forgot it. Nobody at Digit Socialz can see your PIN."}
        </p>
        <form onSubmit={savePin} className="mt-5 space-y-4">
          {pinSet && (
            <div className="flex gap-2">
              <button type="button" onClick={() => setPinMode("change")} className={pinMode === "change" ? "btn-primary min-h-11 px-4 text-sm" : "btn-ghost min-h-11 px-4 text-sm"}>Change PIN</button>
              <button type="button" onClick={() => setPinMode("reset")} className={pinMode === "reset" ? "btn-primary min-h-11 px-4 text-sm" : "btn-ghost min-h-11 px-4 text-sm"}>Forgot PIN</button>
            </div>
          )}
          {pinSet && pinMode === "change" && (
            <div><label className="label" htmlFor="pin-current">Current PIN</label>
              <input id="pin-current" type="password" inputMode="numeric" autoComplete="off" className="input mt-2 text-center text-lg tracking-[0.4em]"
                value={pinForm.currentPin} onChange={(e) => setPinForm({ ...pinForm, currentPin: e.target.value.replace(/\D/g, "").slice(0, 4) })} /></div>
          )}
          {pinSet && pinMode === "reset" && (
            <div><label className="label" htmlFor="pin-password">Account password</label>
              <input id="pin-password" type="password" autoComplete="current-password" className="input mt-2"
                value={pinForm.password} onChange={(e) => setPinForm({ ...pinForm, password: e.target.value })} /></div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div><label className="label" htmlFor="pin-new">New 4-digit PIN</label>
              <input id="pin-new" type="password" inputMode="numeric" autoComplete="off" className="input mt-2 text-center text-lg tracking-[0.4em]"
                value={pinForm.pin} onChange={(e) => setPinForm({ ...pinForm, pin: e.target.value.replace(/\D/g, "").slice(0, 4) })} /></div>
            <div><label className="label" htmlFor="pin-confirm">Confirm PIN</label>
              <input id="pin-confirm" type="password" inputMode="numeric" autoComplete="off" className="input mt-2 text-center text-lg tracking-[0.4em]"
                value={pinForm.confirm} onChange={(e) => setPinForm({ ...pinForm, confirm: e.target.value.replace(/\D/g, "").slice(0, 4) })} /></div>
          </div>
          <button type="submit" disabled={savingPin} className="btn-primary min-h-[52px] w-full px-5 sm:w-auto sm:min-w-44">
            {savingPin ? "Saving…" : pinSet === false ? "Set PIN" : pinMode === "reset" ? "Reset PIN" : "Change PIN"}
          </button>
        </form>
      </section>

      {/* Account links */}
      <section className="card overflow-hidden" aria-label="Account links">
        {links.map(({ href, label, sub, icon: Icon }, i) => (
          <Link
            key={href}
            href={href}
            className={`flex min-h-[64px] min-w-0 items-center gap-3.5 p-4 transition-colors duration-150 hover:bg-raised/60 sm:px-5 ${i > 0 ? "border-t border-line" : ""}`}
          >
            <span className="icon-tile h-10 w-10"><Icon className="h-5 w-5" /></span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px] font-bold text-cream">{label}</span>
              <span className="block truncate text-[13px] text-muted">{sub}</span>
            </span>
            <ChevronRightIcon className="h-4 w-4 shrink-0 text-faint" />
          </Link>
        ))}
      </section>

      {/* Appearance */}
      <section className="card p-5 sm:p-6" aria-labelledby="profile-appearance-title">
        <h2 id="profile-appearance-title" className="font-display text-lg font-extrabold tracking-tight text-cream">
          Appearance
        </h2>
        <p className="mt-1.5 text-sm leading-relaxed text-muted">
          Choose light, dark, or follow your phone.
        </p>
        <div className="mt-4">
          <ThemeToggle />
        </div>
      </section>

      {/* Log out */}
      <section className="card p-5 sm:p-6" aria-label="Log out">
        <p className="flex items-center gap-2 text-sm font-semibold text-muted">
          <ShieldIcon className="h-4 w-4 shrink-0 text-accent" />
          Done for now? Log out on shared phones to keep your purchases private.
        </p>
        <LogoutButton
          redirectTo="/"
          className="btn-secondary mt-4 min-h-[52px] w-full px-5 hover:border-error/60 hover:text-error sm:w-auto sm:min-w-44"
        />
      </section>
    </div>
  );
}
