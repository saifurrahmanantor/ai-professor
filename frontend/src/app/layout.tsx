import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { Shell } from '@/components/shell/Shell';
import { AuthProvider } from '@/lib/auth';
import { THEME_SCRIPT } from '@/lib/theme-script';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'AI Professor', template: '%s | AI Professor' },
  description: 'A personal professor for university subjects: conversation, PDFs, quizzes, interactive figures and a study plan, in English and Bangla.',
  appleWebApp: { capable: true, title: 'AI Professor' },
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', interactiveWidget: 'resizes-content', themeColor: [{ media: '(prefers-color-scheme: dark)', color: '#1b0b13' }, { media: '(prefers-color-scheme: light)', color: '#f8eff1' }] };

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="en" suppressHydrationWarning><head><script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} /></head><body><AuthProvider><Shell>{children}</Shell></AuthProvider></body></html>;
}
