"use client";

import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { LogOutIcon } from "lucide-react";
import { useTheme } from "next-themes";
import { useState, useSyncExternalStore } from "react";

import { Button } from "#/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "#/components/ui/card";
import { Field, FieldLabel } from "#/components/ui/field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "#/components/ui/select";
import { Switch } from "#/components/ui/switch";
import { hasAdminRole, signOut, useSession } from "#/lib/auth/client";
import { getShowAllFacilitiesPreference, setShowAllFacilitiesPreference } from "#/lib/preferences";

import { PlatformPageHeader } from "./-components/platform-page-header";

export const Route = createFileRoute("/(platform)/(dashboard)/settings")({
  component: Page,
});

const THEME_OPTIONS = [
  { value: "system", label: "System", description: "Follow your device's theme setting." },
  { value: "light", label: "Light", description: "Always use light mode." },
  { value: "dark", label: "Dark", description: "Always use dark mode." },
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

  const handleShowAllFacilitiesChange = (checked: boolean) => {
    if (!userId) return;
    setShowAllFacilitiesPreference(userId, checked);
    refreshPreference((value) => value + 1);
  };

  const handleSignOut = async () => {
    await signOut();
    navigate({ to: "/" });
  };

  return (
    <div className="flex flex-1 flex-col gap-6 p-6">
      <PlatformPageHeader description="Manage your application preferences." title="Settings" />

      <div className="flex flex-col gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Appearance</CardTitle>
            <CardDescription>Choose how Facilix looks on your device.</CardDescription>
          </CardHeader>
          <CardContent>
            <Field orientation="vertical">
              <FieldLabel htmlFor="theme-select">Theme</FieldLabel>
              <Select onValueChange={(value) => setTheme(value)} value={mounted ? theme : undefined}>
                <SelectTrigger className="w-full" id="theme-select">
                  <SelectValue placeholder="Select a theme" />
                </SelectTrigger>
                <SelectContent>
                  {THEME_OPTIONS.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>

            {mounted && theme && (
              <p className="mt-3 text-xs text-muted-foreground">
                {THEME_OPTIONS.find((o) => o.value === theme)?.description}
              </p>
            )}
          </CardContent>
        </Card>

        {isAdmin && (
          <Card>
            <CardHeader>
              <CardTitle>Facilities</CardTitle>
              <CardDescription>Configure administrative facility visibility.</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex items-center justify-between gap-4">
                <div>
                  <label className="text-sm font-medium" htmlFor="show-all-facilities">
                    Show All Facilities
                  </label>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Include facilities where you are not listed as a member on the Facilities page.
                  </p>
                </div>
                <Switch
                  checked={showAllFacilities}
                  disabled={!isFacilityPreferenceLoaded}
                  id="show-all-facilities"
                  onCheckedChange={handleShowAllFacilitiesChange}
                />
              </div>
            </CardContent>
          </Card>
        )}

        <Card>
          <CardHeader>
            <CardTitle>Account</CardTitle>
            <CardDescription>Manage your account actions.</CardDescription>
          </CardHeader>
          <CardContent>
            <Button onClick={handleSignOut} variant="destructive">
              <LogOutIcon className="size-4" />
              Sign Out
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
