"use client";

import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { LogOutIcon } from "lucide-react";
import { useTheme } from "next-themes";
import { useState, useSyncExternalStore } from "react";
import { toast } from "sonner";

import { Button } from "#/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "#/components/ui/card";
import { Field, FieldContent, FieldDescription, FieldLabel } from "#/components/ui/field";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "#/components/ui/select";
import { Switch } from "#/components/ui/switch";
import { hasAdminRole, signOut, useSession } from "#/lib/auth/client";
import { getShowAllFacilitiesPreference, setShowAllFacilitiesPreference } from "#/lib/preferences";

import { PlatformPageHeader } from "./-components/platform-page-header";

export const Route = createFileRoute("/(platform)/(dashboard)/settings")({
  component: Page,
  head: () => ({ meta: [{ title: "Settings | Facilix" }] }),
});

const THEME_OPTIONS = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
] as const;

const subscribeToHydration = () => () => {};
const getHydratedSnapshot = () => true;
const getServerSnapshot = () => false;

function Page() {
  const { theme, setTheme } = useTheme();
  const { data: session, isPending: isSessionPending } = useSession();
  const isAdmin = hasAdminRole(session?.user);
  const userId = session?.user.id;
  const mounted = useSyncExternalStore(subscribeToHydration, getHydratedSnapshot, getServerSnapshot);
  const [, refreshPreference] = useState(0);
  const showAllFacilities = mounted && isAdmin && userId ? getShowAllFacilitiesPreference(userId) : false;
  const isFacilityPreferenceLoaded = mounted && !isSessionPending && (!isAdmin || Boolean(userId));
  const navigate = useNavigate();
  const [isSigningOut, setIsSigningOut] = useState(false);

  const handleShowAllFacilitiesChange = (checked: boolean) => {
    if (!userId) return;
    setShowAllFacilitiesPreference(userId, checked);
    refreshPreference((value) => value + 1);
  };

  const handleSignOut = async () => {
    setIsSigningOut(true);
    try {
      const { error } = await signOut();
      if (error) throw new Error(error.message);
      await navigate({ to: "/" });
    } catch {
      toast.error("Unable to sign out. Check your connection and try again.");
      setIsSigningOut(false);
    }
  };

  return (
    <div className="flex flex-1 flex-col gap-4 p-4 sm:gap-6 sm:p-6">
      <PlatformPageHeader title="Settings" />

      <div className="flex w-full max-w-2xl flex-col gap-4 sm:gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Appearance</CardTitle>
          </CardHeader>
          <CardContent>
            <Field orientation="horizontal">
              <FieldContent>
                <FieldLabel htmlFor="theme-select">Theme</FieldLabel>
                <FieldDescription>Saved on this device.</FieldDescription>
              </FieldContent>
              <Select onValueChange={setTheme} value={mounted ? theme : undefined}>
                <SelectTrigger className="w-44" id="theme-select">
                  <SelectValue placeholder="Select a theme" />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {THEME_OPTIONS.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </Field>
          </CardContent>
        </Card>

        {isAdmin ? (
          <Card>
            <CardHeader>
              <CardTitle>Administration</CardTitle>
            </CardHeader>
            <CardContent>
              <Field orientation="horizontal">
                <FieldContent>
                  <FieldLabel htmlFor="show-all-facilities">Show All Facilities</FieldLabel>
                  <FieldDescription>Lists every facility, including those where you are not a member.</FieldDescription>
                </FieldContent>
                <Switch
                  checked={showAllFacilities}
                  disabled={!isFacilityPreferenceLoaded}
                  id="show-all-facilities"
                  onCheckedChange={handleShowAllFacilitiesChange}
                />
              </Field>
            </CardContent>
          </Card>
        ) : null}

        <Card>
          <CardHeader>
            <CardTitle>Account</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{session?.user.name ?? "Signed In"}</p>
              <p className="truncate text-muted-foreground">{session?.user.email}</p>
            </div>
            <Button disabled={isSigningOut} onClick={() => void handleSignOut()} variant="outline">
              <LogOutIcon data-icon="inline-start" />
              {isSigningOut ? "Signing Out…" : "Sign Out"}
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
