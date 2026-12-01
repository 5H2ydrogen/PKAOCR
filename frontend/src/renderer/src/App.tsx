import { useState, type CSSProperties, type ReactElement } from 'react'
import { Mail, ReceiptText, ScanLine } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import {
  Sidebar,
  SidebarContent,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider
} from '@/components/ui/sidebar'
import { Workbench } from '@/pages/Workbench'
import { EmailIO } from '@/pages/EmailIO'

const pages = [
  { id: 'workbench', label: '报销工作台', icon: ReceiptText },
  { id: 'emailio', label: 'EmailIO', icon: Mail }
] as const

type Page = (typeof pages)[number]['id']

export default function App(): ReactElement {
  const [page, setPage] = useState<Page>('workbench')

  return (
    <SidebarProvider
      className="app-shell"
      style={{ '--sidebar-width': '3.75rem' } as CSSProperties}
    >
      <Sidebar collapsible="none" className="shrink-0">
        <SidebarHeader className="brand">
          <div className="brand-mark">
            <ScanLine aria-hidden="true" />
          </div>
          <span className="sr-only">PKAOCR</span>
        </SidebarHeader>
        <SidebarContent className="items-center overflow-visible pt-2">
          <nav aria-label="主导航">
            <SidebarMenu className="gap-1">
              {pages.map(({ id, label, icon: Icon }) => (
                <SidebarMenuItem key={id}>
                  <SidebarMenuButton
                    type="button"
                    className="app-nav-button"
                    isActive={page === id}
                    aria-current={page === id ? 'page' : undefined}
                    aria-label={label}
                    tooltip={{ children: label, hidden: false }}
                    onClick={() => setPage(id)}
                  >
                    <Icon aria-hidden="true" />
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </nav>
        </SidebarContent>
      </Sidebar>
      <SidebarInset className="app-frame shadow-sm">
        <header className="workspace-bar">
          <Badge variant="outline" className="mode-badge">
            <span aria-hidden="true" />
            本地工作台
          </Badge>
        </header>
        <Workbench hidden={page !== 'workbench'} />
        <EmailIO hidden={page !== 'emailio'} />
      </SidebarInset>
    </SidebarProvider>
  )
}
