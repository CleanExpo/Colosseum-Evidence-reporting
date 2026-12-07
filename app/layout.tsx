import { Analytics } from '@vercel/analytics/next'
import { Sora, DM_Sans, Montserrat } from 'next/font/google'
import type { Metadata, Viewport } from 'next'
import './globals.css'
import './theme.css'
import './experience.css'
import './gradient.css'
import './report.css'
import './auth.css'
import './site.css'
import { Toaster } from '@/components/toast'

const fraunces = Sora({ subsets: ['latin'], variable: '--font-fraunces', display: 'swap' })
const manrope = DM_Sans({ subsets: ['latin'], variable: '--font-manrope', display: 'swap' })
const montserrat = Montserrat({ subsets: ['latin'], variable: '--font-site', display: 'swap' })

export const metadata: Metadata = {
  title: 'Colosseum · Evidence reports for mould and indoor-air jobs',
  description: 'Colosseum turns a restoration job’s records into one evidence report you can explain, line by line. Built for Australian restorers.',
  icons: {
    icon: [{ url: '/icon.svg', type: 'image/svg+xml' }],
  },
}

export const viewport: Viewport = {
  colorScheme: 'light',
  themeColor: '#070b18',
  width: 'device-width',
  initialScale: 1,
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en-AU" className={`bg-background ${fraunces.variable} ${manrope.variable} ${montserrat.variable}`}>
      <body className="font-sans antialiased">
        {children}
        <Toaster />
        {process.env.NODE_ENV === 'production' && <Analytics />}
      </body>
    </html>
  )
}
