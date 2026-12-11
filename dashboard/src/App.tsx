import { useEffect } from "react"
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"
import { AppSidebar } from "@/components/app-sidebar"
import { SiteHeader } from "@/components/site-header"
import { WalletPicker } from "@/components/wallet-ui"
import { startPolling } from "@/lib/api"
import { discover } from "@/lib/wallet"
import { useRoute } from "@/lib/router"
import { OverviewPage } from "@/pages/overview"
import { PostsPage } from "@/pages/posts"
import { PostPage } from "@/pages/post"
import { WritePage } from "@/pages/write"
import { DeskPage } from "@/pages/desk"
import { AuthorsPage } from "@/pages/authors"
import { VerifyPage } from "@/pages/verify"

let discovered = false

export default function App() {
  const route = useRoute()
  useEffect(() => {
    startPolling()
    if (!discovered) {
      discovered = true
      discover()
    }
  }, [])
  useEffect(() => {
    window.scrollTo({ top: 0 })
  }, [route.page, route.page === "posts" ? route.slug : null])
  return (
    <SidebarProvider>
      <AppSidebar route={route} />
      <SidebarInset>
        <SiteHeader route={route} />
        <div className="mx-auto w-full max-w-[1440px] px-4 py-6 md:px-8 md:py-8">
          {route.page === "overview" && <OverviewPage />}
          {route.page === "posts" && (route.slug ? <PostPage slug={route.slug} /> : <PostsPage />)}
          {route.page === "write" && <WritePage />}
          {route.page === "desk" && <DeskPage />}
          {route.page === "authors" && <AuthorsPage address={route.address} />}
          {route.page === "verify" && <VerifyPage route={route} />}
        </div>
      </SidebarInset>
      <WalletPicker />
    </SidebarProvider>
  )
}
