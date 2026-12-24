import { hasAdminRole } from "#/lib/auth/client";

type User = { id: string } | undefined;

const showAllKey = (user: { id: string }) => `facilix.show-all-facilities.${user.id}`;

/** Whether an admin chose, in this browser, to list the facilities where they are not a member too. */
export function showsAllFacilities(user: User): boolean {
  return user !== undefined && hasAdminRole(user) && localStorage.getItem(showAllKey(user)) === "true";
}

export function setShowsAllFacilities(user: User, isEnabled: boolean) {
  if (user) localStorage.setItem(showAllKey(user), String(isEnabled));
}
