import { createRootRoute, HeadContent, Scripts } from "@tanstack/react-router";

import AppProvider from "#/components/app-provider";
import ConceptNotice from "#/components/concept-notice";
import { ScrollArea } from "#/components/ui/scroll-area";

import appCss from "#/styles.css?url";

export const Route = createRootRoute({
  head: () => ({
    meta: [
      {
        charSet: "utf-8",
      },
      {
        name: "viewport",
        content: "width=device-width, initial-scale=1",
      },
      {
        title: "Facilix",
      },
      {
        name: "description",
        content:
          "Map a facility, watch its cameras and sensors, and get alerts with evidence when something needs you.",
      },
    ],
    links: [
      {
        rel: "icon",
        href: "/icon.png",
      },
      {
        rel: "stylesheet",
        href: appCss,
      },
    ],
  }),
  shellComponent: ({ children }) => (
    <html lang={"en"} suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body className={"antialiased"}>
        <AppProvider>
          <ScrollArea className={"h-dvh w-dvw"}>{children}</ScrollArea>
        </AppProvider>
        <ConceptNotice />
        <Scripts />
      </body>
    </html>
  ),
});
