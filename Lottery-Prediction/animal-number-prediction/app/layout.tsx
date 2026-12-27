import React from "react"
import type { Metadata } from 'next'
import { Geist, Geist_Mono } from 'next/font/google'
import { Analytics } from '@vercel/analytics/next'
import { Sidebar } from "@/components/layout/sidebar"
import { TrainingProvider } from "@/contexts/training-context"
import { ClaudeChat } from "@/components/ClaudeChat"
import './globals.css'

const _geist = Geist({ subsets: ["latin"] });
const _geistMono = Geist_Mono({ subsets: ["latin"] });

export const metadata: Metadata = {
  title: 'BigWin — Lao Lottery AI',
  description: 'AI-assisted Lao Lao Lottery analysis and prediction dashboard',
  icons: {
    icon: [
      { url: '/icon-light-32x32.png', media: '(prefers-color-scheme: light)' },
      { url: '/icon-dark-32x32.png',  media: '(prefers-color-scheme: dark)'  },
      { url: '/icon.svg', type: 'image/svg+xml' },
    ],
    apple: '/apple-icon.png',
  },
}

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="font-sans antialiased">
        <TrainingProvider>
          <div className="flex h-screen overflow-hidden bg-background">
            <Sidebar />
            <main className="flex-1 overflow-y-auto">
              <div className="animate-fade-up p-6">
                {children}
              </div>
            </main>
          </div>
        </TrainingProvider>
        <ClaudeChat />
        <Analytics />
      </body>
    </html>
  )
}
