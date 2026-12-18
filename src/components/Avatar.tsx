import { profileInitial } from "@/lib/profile-initial";

/**
 * Customer avatar: uploaded profile picture when set, otherwise the
 * glowing initial disc. One component for header, drawer, account
 * and profile so the picture/initial can never disagree.
 */
export default function Avatar({
  name,
  email,
  avatarUrl,
  className = "h-11 w-11 text-base",
}: {
  name?: string | null;
  email?: string | null;
  avatarUrl?: string | null;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={`avatar-orb grid shrink-0 place-items-center ${className}`}
    >
      {avatarUrl ? (
        // Plain img: avatar URLs are Supabase Storage public URLs or
        // demo data URLs; next/image would need remote-pattern config.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={avatarUrl} alt="" width={96} height={96} loading="lazy" />
      ) : (
        profileInitial(name, email)
      )}
    </span>
  );
}
