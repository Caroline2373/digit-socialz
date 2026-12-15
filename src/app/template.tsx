/** Re-mounts on every navigation: smooth page fade/slide transition. */
export default function Template({ children }: { children: React.ReactNode }) {
  return <div className="animate-page">{children}</div>;
}
