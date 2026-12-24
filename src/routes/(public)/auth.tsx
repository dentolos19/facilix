import { createFileRoute, Link, Navigate, useNavigate, useSearch } from "@tanstack/react-router";
import { OctagonAlertIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import Loading from "#/components/loading";
import { Button } from "#/components/ui/button";
import { Card, CardContent } from "#/components/ui/card";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "#/components/ui/field";
import { Input } from "#/components/ui/input";
import { PlatformTabs } from "#/components/ui/platform-tabs";
import { Spinner } from "#/components/ui/spinner";
import { signIn, signUp, useSession } from "#/lib/auth/client";
import { pageHead } from "#/lib/seo";

type AuthMode = "login" | "register";

/** What Better Auth asks for unless told otherwise. */
const MIN_PASSWORD_LENGTH = 8;

const MODES = [
  { id: "login", label: "Sign In" },
  { id: "register", label: "Sign Up" },
] as const;

export const Route = createFileRoute("/(public)/auth")({
  component: AuthPage,
  head: ({ match }) => pageHead(match.search.mode === "register" ? "Sign Up" : "Sign In"),
  validateSearch: (search: Record<string, unknown>): { mode?: AuthMode } => ({
    mode: search.mode === "register" ? "register" : "login",
  }),
});

function AuthPage() {
  const { mode = "login" } = useSearch({ from: Route.id });
  const navigate = useNavigate();
  const { data: session, isPending } = useSession();

  if (isPending) return <Loading />;
  if (session) return <Navigate replace to="/dashboard" />;

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 p-4 [view-transition-name:content]">
      <Link
        className="flex min-h-11 items-center gap-2 px-2 text-base font-semibold tracking-tight outline-none focus-visible:ring-2 focus-visible:ring-ring"
        to="/"
      >
        <img alt="" className="size-7" height={28} src="/icon.png" width={28} />
        Facilix
      </Link>
      <Card className="w-full max-w-sm pt-0">
        <PlatformTabs
          label="Account"
          activeTab={mode}
          onChange={(value) => navigate({ to: "/auth", search: { mode: value }, replace: true })}
          tabs={MODES}
        />
        <AuthForm key={mode} mode={mode} />
      </Card>
    </main>
  );
}

function AuthForm({ mode }: { mode: AuthMode }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, setIsPending] = useState(false);
  const navigate = useNavigate();
  const isRegistering = mode === "register";
  const errorId = error ? "auth-error" : undefined;

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setIsPending(true);
    try {
      const result = isRegistering
        ? await signUp.email({ name, email, password })
        : await signIn.email({ email, password });
      if (result.error) {
        setError(result.error.message ?? "Something went wrong. Please try again.");
        return;
      }
      toast.success(isRegistering ? "Account created" : "Signed in");
      await navigate({ to: "/dashboard" });
    } catch {
      setError("Unable to reach Facilix. Check your connection and try again.");
    } finally {
      setIsPending(false);
    }
  }

  return (
    <CardContent className="flex flex-col gap-5">
      <h1 className="font-heading text-xl font-semibold">
        {isRegistering ? "Create Your Account" : "Sign In to Facilix"}
      </h1>
      <form onSubmit={handleSubmit}>
        <FieldGroup>
          {isRegistering ? (
            <Field>
              <FieldLabel htmlFor="name">Name</FieldLabel>
              <Input
                autoComplete="name"
                id="name"
                onChange={(event) => setName(event.target.value)}
                required
                value={name}
              />
            </Field>
          ) : null}
          <Field>
            <FieldLabel htmlFor="email">Email</FieldLabel>
            <Input
              aria-describedby={errorId}
              autoComplete="email"
              id="email"
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@example.com"
              required
              type="email"
              value={email}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="password">Password</FieldLabel>
            <Input
              aria-describedby={[isRegistering && "password-hint", errorId].filter(Boolean).join(" ") || undefined}
              autoComplete={isRegistering ? "new-password" : "current-password"}
              id="password"
              minLength={isRegistering ? MIN_PASSWORD_LENGTH : undefined}
              onChange={(event) => setPassword(event.target.value)}
              required
              type="password"
              value={password}
            />
            {isRegistering ? (
              <FieldDescription id="password-hint">At least {MIN_PASSWORD_LENGTH} characters.</FieldDescription>
            ) : null}
          </Field>
          {error ? (
            <p className="flex gap-2 bg-destructive/10 px-3 py-2 text-sm text-destructive" id="auth-error" role="alert">
              <OctagonAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
              {error}
            </p>
          ) : null}
          <Button disabled={isPending} size="lg" type="submit">
            {isPending ? <Spinner aria-hidden data-icon="inline-start" /> : null}
            {isRegistering ? (isPending ? "Creating Your Account…" : "Sign Up") : isPending ? "Signing In…" : "Sign In"}
          </Button>
          {isRegistering ? (
            <p className="text-center text-xs text-muted-foreground">
              By signing up, you agree to the{" "}
              <a
                className="text-foreground underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring"
                href="https://dennise.me/terms"
                rel="noopener"
                target="_blank"
              >
                Terms of Service
              </a>{" "}
              and{" "}
              <a
                className="text-foreground underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring"
                href="https://dennise.me/privacy"
                rel="noopener"
                target="_blank"
              >
                Privacy Policy
              </a>
              .
            </p>
          ) : null}
        </FieldGroup>
      </form>
      <p className="text-center text-sm text-muted-foreground">
        {isRegistering ? "Already have an account?" : "No account yet?"}{" "}
        <Link
          className="-my-3 inline-block py-3 text-foreground underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring"
          replace
          search={{ mode: isRegistering ? "login" : "register" }}
          to="/auth"
        >
          {isRegistering ? "Sign In" : "Sign Up"}
        </Link>
      </p>
    </CardContent>
  );
}
