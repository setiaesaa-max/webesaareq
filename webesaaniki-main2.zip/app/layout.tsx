import { Analytics } from '@vercel/analytics/next'
import type { Metadata, Viewport } from 'next'
import { Inter, Space_Grotesk } from 'next/font/google'
import './globals.css'
import { TutorialVideoButton } from '@/components/tutorial-video-button'

const inter = Inter({ subsets: ['latin'], variable: '--font-inter' })
const spaceGrotesk = Space_Grotesk({ subsets: ['latin'], variable: '--font-space-grotesk' })

export const metadata: Metadata = {
  title: 'Setoran Gmail EsaaSetia | Aman dan Terpercaya',
  description: 'Setorkan Gmailmu sekarang dan dapatkan uang. Aman dan terpercaya.',
  generator: 'v0.app',
  keywords: [
    'EsaaSetia',
    'Esaa Setia',
    'Esa Setia',
    'setoran Gmail',
    'setoran Gmail EsaaSetia',
    'freelance',
    'freelance gratis',
    'freelance Gmail',
    'setor Gmail',
    'stor gmail',
    'storan gmail',
    'jual Gmail',
    'jual akun Gmail',
    'uang dari Gmail',
    'dapat uang dari Gmail',
    'Gmail disetujui',
    'Gmail good',
    'Gmail captcha',
    'penghasilan online',
    'cuan dari HP',
    'tarik saldo DANA',
    'tarik saldo SeaBank',
    'aplikasi penghasil uang',
    'web penghasil uang',
  ],
  robots: { index: true, follow: true },
  icons: {
    icon: [{ url: '/esaa-setia-blue.jpg', sizes: '512x512', type: 'image/jpeg' }],
    apple: [{ url: '/esaa-setia-blue.jpg', sizes: '512x512', type: 'image/jpeg' }],
  },
  openGraph: {
    title: 'Setoran Gmail EsaaSetia | Aman dan Terpercaya',
    description: 'Setorkan Gmailmu sekarang dan dapatkan uang. Aman dan terpercaya.',
    type: 'website',
    locale: 'id_ID',
    images: [{ url: '/esaa-setia-brand.jpg', width: 1200, height: 630, alt: 'EsaaSetia Setoran Gmail' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Setoran Gmail EsaaSetia | Aman dan Terpercaya',
    description: 'Setorkan Gmailmu sekarang dan dapatkan uang. Aman dan terpercaya.',
    images: ['/esaa-setia-brand.jpg'],
  },
  appleWebApp: {
    capable: true,
    title: 'Setoran Gmail',
    statusBarStyle: 'black-translucent',
  },
}

export const viewport: Viewport = {
  colorScheme: 'dark',
  themeColor: '#0e0b1f',
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="id" className={`dark ${inter.variable} ${spaceGrotesk.variable}`}>
      <body className="antialiased">
        {children}
        <TutorialVideoButton />
        {process.env.NODE_ENV === 'production' && <Analytics />}
      </body>
    </html>
  )
}
