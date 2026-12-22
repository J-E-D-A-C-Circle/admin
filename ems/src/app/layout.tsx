import type { Metadata } from 'next';
import './globals.css';
import { ToastProvider } from '@/components/ui/toast';
import { EmsThemeProvider } from '@/lib/theme-context';
import EmsAuthGuard from '@/components/ems/EmsAuthGuard';

export const metadata: Metadata = {
  title: 'DVLA & Ghana Post EMS Tracking & Expenditure Control System',
  description: 'Centralized Postal Dispatch Monitoring, Voucher Verification, and Monthly Return Management for DVLA',
  icons: {
    icon: '/logo.png',
    shortcut: '/logo.png',
    apple: '/logo.png',
  },
};

const THEME_INIT_SCRIPT = `
(function() {
  try {
    var t = localStorage.getItem('ems_theme');
    if (t === 'dark') {
      document.documentElement.classList.add('dark');
      document.documentElement.classList.remove('light');
    } else {
      document.documentElement.classList.add('light');
      document.documentElement.classList.remove('dark');
    }
  } catch (e) {}
})();
`;

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        <link rel="icon" href="/logo.png" type="image/png" sizes="any" />
        <link rel="shortcut icon" href="/logo.png" type="image/png" />
        <link rel="apple-touch-icon" href="/logo.png" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Poppins:ital,wght@0,300;0,400;0,500;0,600;0,700;0,800;0,900;1,400&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="font-sans bg-[#f7f8fa] dark:bg-[#070b12] text-zinc-950 dark:text-zinc-100 antialiased min-h-screen selection:bg-zinc-950 selection:text-white dark:selection:bg-emerald-500 dark:selection:text-zinc-950 pt-[3px]">
        <EmsThemeProvider>
          <ToastProvider>
            <EmsAuthGuard>{children}</EmsAuthGuard>
          </ToastProvider>
        </EmsThemeProvider>
      </body>
    </html>
  );
}
