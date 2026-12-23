import { Link } from "@tanstack/react-router";

import { Button } from "#/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "#/components/ui/empty";

interface LoadFailedProps {
  title: string;
  message: string;
  onRetry: () => void;
}

/** Fills a page whose data could not be loaded, with the server's reason and a way out. */
export function LoadFailed({ title, message, onRetry }: LoadFailedProps) {
  return (
    <main className="flex h-dvh w-full items-center justify-center">
      <Empty>
        <EmptyHeader>
          <EmptyTitle>
            <h1>{title}</h1>
          </EmptyTitle>
          <EmptyDescription>{message}</EmptyDescription>
        </EmptyHeader>
        <EmptyContent className="flex-row justify-center">
          <Button onClick={onRetry}>Try Again</Button>
          <Button asChild variant="outline">
            <Link to="/dashboard">Back to Facilities</Link>
          </Button>
        </EmptyContent>
      </Empty>
    </main>
  );
}
