import { createFileRoute, Link, Navigate, useNavigate, useSearch } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";

import Loading from "#/components/loading";
import { Button } from "#/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "#/components/ui/card";
import { Input } from "#/components/ui/input";
import { Label } from "#/components/ui/label";
import { PlatformTabs } from "#/components/ui/platform-tabs";
import { signIn, signUp, useSession } from "#/lib/auth/client";

type AuthMode = "login" | "register";

const MODES = [
  { id: "login", label: "Sign In" },
  { id: "register", label: "Sign Up" },
] as const;

export const Route = createFileRoute("/(public)/auth")({
  component: AuthPage,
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
    <main className="flex min-h-dvh items-center justify-center p-4">
      <Card className="w-full max-w-sm pt-0">
        <PlatformTabs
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
      toast.success(isRegistering ? "Account created. Welcome to Facilix!" : "Welcome back!");
      await navigate({ to: "/dashboard" });
    } catch {
      setError("Unable to reach Facilix. Check your connection and try again.");
    } finally {
      setIsPending(false);
    }
  }

  return (
    <>
      <CardHeader className="text-center">
        <CardTitle className="text-2xl">
          <h1>{isRegistering ? "Sign Up" : "Sign In"}</h1>
        </CardTitle>
        <CardDescription>
          {isRegistering ? "Fill in your details to get started." : "Enter your credentials to continue."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form className="flex flex-col gap-4" onSubmit={handleSubmit}>
          {isRegistering && (
            <div className="flex flex-col gap-2">
              <Label htmlFor="name">Name</Label>
              <Input
                autoComplete="name"
                id="name"
                onChange={(event) => setName(event.target.value)}
                required
                value={name}
              />
            </div>
          )}
          <div className="flex flex-col gap-2">
            <Label htmlFor="email">Email</Label>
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
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="password">Password</Label>
            <Input
              aria-describedby={errorId}
              autoComplete={isRegistering ? "new-password" : "current-password"}
              id="password"
              minLength={isRegistering ? 8 : undefined}
              onChange={(event) => setPassword(event.target.value)}
              required
              type="password"
              value={password}
            />
          </div>
          {error && (
            <p className="bg-destructive/10 px-3 py-2 text-sm text-destructive" id="auth-error" role="alert">
              {error}
            </p>
          )}
          <Button disabled={isPending} type="submit">
            {isRegistering ? (isPending ? "Signing Up…" : "Sign Up") : isPending ? "Signing In…" : "Sign In"}
          </Button>
          <p className="text-center text-sm text-muted-foreground">
            {isRegistering ? "Already have an account?" : "Don't have an account?"}{" "}
            <Link
              className="underline underline-offset-2"
              search={{ mode: isRegistering ? "login" : "register" }}
              to="/auth"
            >
              {isRegistering ? "Sign In" : "Sign Up"}
            </Link>
          </p>
        </form>
      </CardContent>
    </>
  );
}
