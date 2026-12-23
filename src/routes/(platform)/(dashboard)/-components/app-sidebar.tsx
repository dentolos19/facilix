import { Link, useLocation } from "@tanstack/react-router";
import { Building2Icon, GaugeIcon, PanelLeftIcon, SettingsIcon, ShieldIcon, WorkflowIcon } from "lucide-react";

import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from "#/components/ui/sidebar";

const NAV_MAIN = [
  { title: "Facilities", url: "/dashboard", icon: Building2Icon },
  { title: "Overview", url: "/overview", icon: GaugeIcon },
  { title: "Security", url: "/security", icon: ShieldIcon },
  { title: "Workflows", url: "/workflows", icon: WorkflowIcon },
  { title: "Settings", url: "/settings", icon: SettingsIcon },
] as const;

export function AppSidebar() {
  const location = useLocation();
  const { setOpenMobile, state, toggleSidebar } = useSidebar();
  const sidebarToggleLabel = state === "expanded" ? "Collapse Sidebar" : "Expand Sidebar";

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton asChild size="lg">
              <Link to="/dashboard">
                <img alt="" className="size-8" height={32} src="/icon.png" width={32} />
                <div className="flex flex-col gap-0.5 leading-none">
                  <span className="font-heading font-semibold">Facilix</span>
                  <span className="text-xs text-muted-foreground">Operations Center</span>
                </div>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent aria-label="Main" role="navigation">
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              {NAV_MAIN.map((item) => (
                <SidebarMenuItem key={item.title}>
                  <SidebarMenuButton asChild isActive={location.pathname === item.url} tooltip={item.title}>
                    <Link onClick={() => setOpenMobile(false)} to={item.url}>
                      <item.icon />
                      <span>{item.title}</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter className="hidden md:flex">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton onClick={toggleSidebar} tooltip={sidebarToggleLabel}>
              <PanelLeftIcon />
              <span>{sidebarToggleLabel}</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>

      <SidebarRail />
    </Sidebar>
  );
}
