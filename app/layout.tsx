import type { Metadata } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'Fix First',
  description:
    'Accessibility violations from four real sites, drawn on the page and ranked by impact, reach and effort.',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
