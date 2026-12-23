import { getRequest } from "@tanstack/react-start/server";
import { env } from "cloudflare:workers";

import { type AccessContext, canAccessFacility, getAccess } from "#/lib/auth/guard";
import { HttpError } from "#/lib/http.server";

export function getAccessContext(): Promise<AccessContext | null> {
  return getAccess(getRequest(), env.DATABASE);
}

export async function requireAccessContext(): Promise<AccessContext> {
  const access = await getAccessContext();
  if (!access) throw new HttpError(401, "Sign in to continue.");
  return access;
}

export async function requireFacilityAccess(facilityId: string): Promise<AccessContext> {
  const access = await requireAccessContext();
  if (!(await canAccessFacility(access, facilityId, env.DATABASE))) {
    throw new HttpError(403, "You do not have access to this facility.");
  }
  return access;
}
