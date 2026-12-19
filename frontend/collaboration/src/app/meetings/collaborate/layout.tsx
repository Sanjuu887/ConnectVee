// Nested layout for /meetings/collaborate.
// Inherits the authenticated Clerk + Convex provider from the root layout.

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
