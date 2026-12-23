import { createFileRoute, Navigate, Outlet } from "@tanstack/react-router";

import Loading from "#/components/loading";
import { useSession } from "#/lib/auth/client";

export const Route = createFileRoute("/(platform)")({
  component: Layout,
});

// This only decides what to show. Every server function and route checks the session and the facility itself.
function Layout() {
  const { data: session, isPending } = useSession();

  if (isPending) return <Loading />;
  if (!session) return <Navigate to="/auth" />;
  return <Outlet />;
}
