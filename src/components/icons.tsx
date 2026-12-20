/**
 * Inline SVG icon set — one consistent outline style throughout:
 * 1.8px stroke, round caps and joins. No emoji in the UI.
 */
type P = { className?: string; filled?: boolean };
const base = (path: React.ReactNode) =>
  function Icon({ className = "h-5 w-5", filled = false }: P) {
    return (
      <svg
        viewBox="0 0 24 24"
        fill={filled ? "currentColor" : "none"}
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={className}
        aria-hidden="true"
      >
        {path}
      </svg>
    );
  };

export const BoltIcon = base(
  <path d="M13 2 4.5 13.5H11L9.5 22 19 10h-6.5L13 2z" />,
);
export const ShieldIcon = base(
  <>
    <path d="M12 3l7 3v5c0 4.5-3 8.2-7 10-4-1.8-7-5.5-7-10V6l7-3z" />
    <path d="m9 12 2 2 4-4" />
  </>,
);
export const LockIcon = base(
  <>
    <rect x="5" y="11" width="14" height="9" rx="2" />
    <path d="M8 11V8a4 4 0 0 1 8 0v3" />
  </>,
);
export const ChatIcon = base(
  <path d="M21 12a8 8 0 0 1-8 8H4l-1 1V12a8 8 0 0 1 8-8h2a8 8 0 0 1 8 8z" />,
);
export const CartIcon = base(
  <>
    <circle cx="9" cy="20" r="1.4" />
    <circle cx="17" cy="20" r="1.4" />
    <path d="M3 3h2l2.4 12.2a1.5 1.5 0 0 0 1.5 1.2h7.9a1.5 1.5 0 0 0 1.5-1.2L20 7H6" />
  </>,
);
export const BagIcon = base(
  <>
    <path d="M5 8h14l-1.2 12.2a1.8 1.8 0 0 1-1.8 1.8H8a1.8 1.8 0 0 1-1.8-1.8L5 8z" />
    <path d="M8.5 11V6.5a3.5 3.5 0 0 1 7 0V11" />
  </>,
);
export const SearchIcon = base(
  <>
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-3.5-3.5" />
  </>,
);
export const CheckIcon = base(<path d="m4 12.5 5 5L20 6.5" />);
export const CopyIcon = base(
  <>
    <rect x="9" y="9" width="11" height="11" rx="2" />
    <path d="M5 15V6a2 2 0 0 1 2-2h9" />
  </>,
);
export const UserIcon = base(
  <>
    <circle cx="12" cy="8" r="4" />
    <path d="M4 21c1.5-3.5 4.5-5 8-5s6.5 1.5 8 5" />
  </>,
);
export const ArrowRightIcon = base(
  <>
    <path d="M4 12h16" />
    <path d="m14 6 6 6-6 6" />
  </>,
);
export const MailIcon = base(
  <>
    <rect x="3" y="5" width="18" height="14" rx="2" />
    <path d="m3 7 9 6 9-6" />
  </>,
);
export const PackageIcon = base(
  <>
    <path d="M12 3 4 7v10l8 4 8-4V7l-8-4z" />
    <path d="M4 7l8 4 8-4M12 11v10" />
  </>,
);
export const ClockIcon = base(
  <>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3 2" />
  </>,
);
export const HomeIcon = base(
  <>
    <path d="m3 10.5 9-7.5 9 7.5" />
    <path d="M5 9.5V21h14V9.5" />
    <path d="M9.5 21v-6h5v6" />
  </>,
);
export const GridIcon = base(
  <>
    <rect x="3.5" y="3.5" width="7" height="7" rx="2" />
    <rect x="13.5" y="3.5" width="7" height="7" rx="2" />
    <rect x="3.5" y="13.5" width="7" height="7" rx="2" />
    <rect x="13.5" y="13.5" width="7" height="7" rx="2" />
  </>,
);
export const ReceiptIcon = base(
  <>
    <path d="M6 3h12v18l-2-1.5L14 21l-2-1.5L10 21l-2-1.5L6 21V3z" />
    <path d="M9 8h6M9 12h6" />
  </>,
);
export const MenuIcon = base(<path d="M4 7h16M4 12h10M4 17h16" />);
export const XIcon = base(<path d="m6 6 12 12M18 6 6 18" />);
export const SlidersIcon = base(
  <>
    <path d="M5 7h9M18 7h1M5 12h3M12 12h7M5 17h11M20 17h-1" />
    <circle cx="16" cy="7" r="2" />
    <circle cx="10" cy="12" r="2" />
    <circle cx="18" cy="17" r="2" />
  </>,
);
export const HeadsetIcon = base(
  <>
    <path d="M4 13a8 8 0 0 1 16 0" />
    <rect x="3" y="13" width="4" height="7" rx="2" />
    <rect x="17" y="13" width="4" height="7" rx="2" />
    <path d="M19 20a3 3 0 0 1-3 2h-3" />
  </>,
);
export const ChevronRightIcon = base(<path d="m9 5 7 7-7 7" />);
export const SparklesIcon = base(
  <>
    <path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3z" />
    <path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15z" />
  </>,
);
export const EyeIcon = base(
  <>
    <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
    <circle cx="12" cy="12" r="3" />
  </>,
);
export const LogoutIcon = base(
  <>
    <path d="M9 21H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3" />
    <path d="m16 17 5-5-5-5M21 12H9" />
  </>,
);
export const WalletIcon = base(
  <>
    <path d="M3 7a2 2 0 0 1 2-2h13v3" />
    <path d="M3 7v10a2 2 0 0 0 2 2h16a1 1 0 0 0 1-1V9a1 1 0 0 0-1-1H5a2 2 0 0 1-2-1z" />
    <circle cx="17" cy="14" r="1.2" fill="currentColor" stroke="none" />
  </>,
);
export const ImageIcon = base(
  <>
    <rect x="3" y="5" width="18" height="14" rx="2" />
    <circle cx="8.5" cy="10" r="1.6" />
    <path d="m21 15-4.5-4.5L9 18" />
  </>,
);
export const UploadIcon = base(
  <>
    <path d="M12 16V4m0 0L7 9m5-5 5 5" />
    <path d="M4 20h16" />
  </>,
);
export const TrashIcon = base(
  <>
    <path d="M4 7h16M9 7V4h6v3m-8 0 1 13h8l1-13" />
    <path d="M10 11v6M14 11v6" />
  </>,
);
export const SunIcon = base(<><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></>);
export const MoonIcon = base(<path d="M20 13.5A8.5 8.5 0 1 1 10.5 4a7 7 0 0 0 9.5 9.5z" />);
export const BellIcon = base(<><path d="M6 16v-5a6 6 0 0 1 12 0v5l1.5 3h-15L6 16z" /><path d="M10 21a2.2 2.2 0 0 0 4 0" /></>);
export const HeartIcon = base(<path d="M12 20.5S3.5 15 3.5 9.3A4.8 4.8 0 0 1 12 6a4.8 4.8 0 0 1 8.5 3.3c0 5.7-8.5 11.2-8.5 11.2z" />);
export const MoreIcon = base(<><circle cx="5" cy="12" r="1.3" fill="currentColor" stroke="none" /><circle cx="12" cy="12" r="1.3" fill="currentColor" stroke="none" /><circle cx="19" cy="12" r="1.3" fill="currentColor" stroke="none" /></>);
export const PlusIcon = base(<path d="M12 5v14M5 12h14" />);
export const PhoneIcon = base(
  <>
    <rect x="7" y="2.5" width="10" height="19" rx="2.5" />
    <path d="M10.5 5h3" />
    <path d="M11 18.5h2" />
  </>,
);
