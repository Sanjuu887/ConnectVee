// Standalone layout for /meetings/collaborate
// This nested layout provides a plain ConvexProvider (no Clerk auth) so the
// page works inside iframes without a browser Clerk session.

export const metadata = {
  title: { absolute: "ConnectVee · Collaboration" },
};

export default function CollaborateLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
