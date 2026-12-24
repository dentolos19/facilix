import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRightIcon } from "lucide-react";

import { Button } from "#/components/ui/button";
import { useSession } from "#/lib/auth/client";
import { homeHead } from "#/lib/seo";

import { ExampleMap } from "./-components/example-map";

export const Route = createFileRoute("/(public)/")({
  component: Home,
  head: homeHead,
});

const FEATURES = [
  {
    description:
      "Draw your zones, or upload a picture of your floor plan and let AI draft them. Place cameras, sensors, and gateways where they are, then look around in 3D.",
    title: "Factory Map",
  },
  {
    description:
      "Watch every camera on one wall. Recordings are checked for people in restricted areas, missing protective equipment, busy loading bays, pests, spills, and unsafe situations.",
    title: "CCTV Cameras",
  },
  {
    description:
      "Follow temperature, humidity, air quality, vibration, leaks, and doors. Set a limit, and Facilix raises an event when a reading goes above it.",
    title: "Sensors",
  },
  {
    description:
      "See what needs attention first across all your facilities. Each event opens at its place on the map, with the frame or the reading that raised it.",
    title: "Events",
  },
  {
    description: "Ask about devices, readings, events, and footage in your own words.",
    title: "Assistant",
  },
];

const STEPS = [
  { description: "Start empty, or from a picture of your floor plan.", title: "Create a facility" },
  { description: "Choose what each camera looks for and the limit of each sensor.", title: "Place your devices" },
  { description: "Events appear on the map as cameras and sensors report them.", title: "Start monitoring" },
];

function Home() {
  const { data: session } = useSession();

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-30 border-b bg-background">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <span className="flex items-center gap-2 text-base font-semibold tracking-tight">
            <img alt="" className="size-7" height={28} src="/icon.png" width={28} />
            Facilix
          </span>
          <nav aria-label="Account" className="flex items-center gap-2">
            {session ? (
              <Button asChild>
                <Link to="/dashboard">Open Dashboard</Link>
              </Button>
            ) : (
              <>
                <Button asChild variant="ghost">
                  <Link search={{ mode: "login" }} to="/auth">
                    Sign In
                  </Link>
                </Button>
                <Button asChild>
                  <Link search={{ mode: "register" }} to="/auth">
                    Get Started
                  </Link>
                </Button>
              </>
            )}
          </nav>
        </div>
      </header>

      <main className="flex-1 [view-transition-name:content]">
        <section className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-12 sm:px-6 md:py-16 lg:grid-cols-2 lg:gap-14 lg:py-20">
          <div>
            <h1 className="font-heading text-[1.75rem] leading-[1.15] font-bold tracking-tight text-balance sm:text-4xl sm:leading-[1.15]">
              Your whole factory floor on one map
            </h1>
            <p className="mt-5 max-w-lg text-base leading-relaxed text-muted-foreground md:text-lg md:leading-relaxed">
              Facilix puts cameras and sensors on a map of your facility, so you see what happened, where, and the
              evidence for it.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              {session ? (
                <Button asChild size="xl">
                  <Link to="/dashboard">
                    Open Dashboard
                    <ArrowRightIcon data-icon="inline-end" />
                  </Link>
                </Button>
              ) : (
                <>
                  <Button asChild size="xl">
                    <Link search={{ mode: "register" }} to="/auth">
                      Map Your Factory
                      <ArrowRightIcon data-icon="inline-end" />
                    </Link>
                  </Button>
                  <Button asChild size="xl" variant="outline">
                    <Link search={{ mode: "login" }} to="/auth">
                      Sign In
                    </Link>
                  </Button>
                </>
              )}
            </div>
          </div>
          <ExampleMap />
        </section>

        <section className="border-t">
          <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 md:py-20">
            <h2 className="font-heading text-2xl font-bold tracking-tight md:text-3xl">What You Can Do</h2>
            <dl className="mt-8 divide-y border-y">
              {FEATURES.map(({ description, title }) => (
                <div className="grid gap-1.5 py-6 md:grid-cols-2 md:gap-14" key={title}>
                  <dt className="font-heading text-lg font-semibold">{title}</dt>
                  <dd className="text-base leading-relaxed text-muted-foreground">{description}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section className="border-t bg-muted/40">
          <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 md:py-20">
            <h2 className="font-heading text-2xl font-bold tracking-tight md:text-3xl">How It Works</h2>
            <ol className="mt-8 grid gap-8 md:grid-cols-3">
              {STEPS.map(({ description, title }, index) => (
                <li className="border-t-2 border-foreground pt-4" key={title}>
                  <h3 className="font-heading text-base font-semibold">
                    {index + 1}. {title}
                  </h3>
                  <p className="mt-1.5 text-base leading-relaxed text-muted-foreground">{description}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="border-t">
          <div className="mx-auto grid max-w-6xl gap-5 px-4 py-14 sm:px-6 md:grid-cols-2 md:gap-14 md:py-20">
            <h2 className="font-heading text-2xl font-bold tracking-tight md:text-3xl">What Is Simulated</h2>
            <div>
              <p className="text-base leading-relaxed text-muted-foreground">
                Facilix is a concept. Its cameras play sample videos, and its sensors make up their readings unless you
                connect one that answers over HTTP. Only the members of a facility and administrators can open it.
              </p>
              <Button asChild className="mt-6" size="xl" variant="outline">
                {session ? (
                  <Link to="/dashboard">Open Dashboard</Link>
                ) : (
                  <Link search={{ mode: "register" }} to="/auth">
                    Create an Account
                  </Link>
                )}
              </Button>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-1 px-4 py-6 text-xs text-muted-foreground sm:px-6">
          <span>© {new Date().getFullYear()} Dennise Catolos. All rights reserved.</span>
          <span>Nanyang Polytechnic x SCCCI</span>
          <span className="flex gap-6">
            <a
              className="inline-flex min-h-11 items-center underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring"
              href="https://dennise.me/privacy"
            >
              Privacy Policy
            </a>
            <a
              className="inline-flex min-h-11 items-center underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring"
              href="https://dennise.me/terms"
            >
              Terms of Service
            </a>
          </span>
        </div>
      </footer>
    </div>
  );
}
