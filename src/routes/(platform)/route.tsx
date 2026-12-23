import { createFileRoute, Outlet, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";

import { Spinner } from "#/components/ui/spinner";
import { useSession } from "#/lib/auth/client";

export const Route = createFileRoute("/(platform)")({
  component: Layout,
});

// This only decides what to show. Every server function and route checks the session and the facility itself.
function Layout() {
  const { data: session, isPending } = useSession();
  const navigate = useNavigate();

  useEffect(() => {
    if (!isPending && !session) {
      navigate({ to: "/auth" });
    }
  }, [session, isPending, navigate]);

  if (isPending) {
    return (
      <div className="flex h-dvh items-center justify-center">
        <Spinner className="size-8" />
      </div>
    );
  }

  if (!session) {
    return null;
  }

  return <Outlet />;
}
