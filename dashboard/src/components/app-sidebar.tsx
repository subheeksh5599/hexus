import { ArrowLeft, FileText, LayoutDashboard, PenLine, ShieldCheck, Inbox, UserRound } from "lucide-react"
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
} from "@/components/ui/sidebar"
import { href, type Page, type Route } from "@/lib/router"

export const NAV: { page: Page; label: string; icon: typeof LayoutDashboard }[] = [
  { page: "overview", label: "Overview", icon: LayoutDashboard },
  { page: "posts", label: "Posts", icon: FileText },
  { page: "write", label: "Write", icon: PenLine },
  { page: "desk", label: "Desk", icon: Inbox },
  { page: "authors", label: "Authors", icon: UserRound },
  { page: "verify", label: "Verify", icon: ShieldCheck },
]

export function Logo({ className = "size-7" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <rect width="32" height="32" rx="8" fill="var(--primary)" />
      <path d="M16 7.5 23.4 11.75v8.5L16 24.5l-7.4-4.25v-8.5z" fill="none" stroke="var(--primary-foreground)" strokeWidth="2" strokeLinejoin="round" />
    </svg>
  )
}

export function AppSidebar({ route }: { route: Route }) {
  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" render={<a href="/" aria-label="Hexus home page" />}>
              <Logo className="size-7 shrink-0" />
              <div className="grid flex-1 text-start leading-tight group-data-[collapsible=icon]:hidden">
                <span className="truncate text-base font-semibold">Hexus</span>
                <span className="truncate text-xs text-muted-foreground">Paid corrections</span>
              </div>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              {NAV.map((n) => (
                <SidebarMenuItem key={n.page}>
                  <SidebarMenuButton
                    isActive={route.page === n.page}
                    tooltip={n.label}
                    render={<a href={href({ page: n.page } as Route)} />}
                  >
                    <n.icon />
                    <span>{n.label}</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton tooltip="Back to site" render={<a href="/" />}>
              <ArrowLeft />
              <span>Back to site</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  )
}
