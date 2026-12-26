/**
 * No page-entrance wrapper (design v30): the fade/rise transform on
 * the whole main content was a compositing culprit for duplicated /
 * ghosted content under the sticky header on iPhone Safari while
 * scrolling. Content renders directly, no transform layer.
 */
export default function PageTransition({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
