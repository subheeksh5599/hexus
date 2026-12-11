import { useEffect } from "react"
import { ChevronRight, PenLine } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Loadable, PageHeader } from "@/components/bits"
import { links, useBackedPosts, useStore } from "@/lib/api"

export function PostsPage() {
  const posts = useBackedPosts()
  const error = useStore((s) => s.postsError)
  const loadPosts = useStore((s) => s.loadPosts)
  useEffect(() => {
    void loadPosts()
  }, [loadPosts])
  return (
    <>
      <PageHeader
        title="Posts"
        sentence="Every post backed on Arc, read from Walrus with each revision labelled."
        actions={
          <Button nativeButton={false} render={<a href="#/write" />}>
            <PenLine aria-hidden />
            Back a post
          </Button>
        }
      />
      <div className="rounded-xl bg-card ring-1 ring-foreground/10">
        <Loadable ready={!!posts} error={error} skeleton={<p className="p-5 text-sm text-muted-foreground">Reading posts from Walrus…</p>}>
          {posts && posts.length === 0 ? (
            <div className="p-6 text-sm">
              <p className="font-medium">No backed posts yet</p>
              <p className="mt-1 text-muted-foreground">Back the first one from Write.</p>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-[40%] ps-5">Post</TableHead>
                  <TableHead className="hidden text-end md:table-cell">Revisions</TableHead>
                  <TableHead className="hidden text-end md:table-cell">Checks paid</TableHead>
                  <TableHead className="hidden text-end md:table-cell">Reports</TableHead>
                  <TableHead>Live badge</TableHead>
                  <TableHead className="w-10" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {posts?.map((p) => (
                  <TableRow key={p.slug} className="cursor-pointer" onClick={() => (location.hash = `#/posts/${p.slug}`)}>
                    <TableCell className="max-w-96 ps-5 py-3">
                      <a href={`#/posts/${p.slug}`} className="block truncate font-medium hover:underline" onClick={(e) => e.stopPropagation()}>
                        {p.title}
                      </a>
                      <span className="code block truncate text-xs text-muted-foreground">{p.slug}</span>
                    </TableCell>
                    <TableCell className="num hidden text-end md:table-cell">{p.revisions}</TableCell>
                    <TableCell className="num hidden text-end md:table-cell">{p.checks}</TableCell>
                    <TableCell className="num hidden text-end md:table-cell">{p.reports}</TableCell>
                    <TableCell>
                      <img src={links.badge(p.slug, `${p.revisions}-${p.checks}-${p.reports}`)} alt={`Badge for ${p.slug}`} className="h-5 max-w-none" />
                    </TableCell>
                    <TableCell>
                      <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Loadable>
      </div>
    </>
  )
}
