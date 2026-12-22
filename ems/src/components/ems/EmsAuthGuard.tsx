'use client';

import React, { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { LogoSpinner } from '@/components/ui/logo-spinner';

function clearSessionStorage() {
  localStorage.removeItem('ems_token');
  localStorage.removeItem('dams_token');
  localStorage.removeItem('ems_user');
  localStorage.removeItem('dams_user');
}

export default function EmsAuthGuard({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const isLoginPage = pathname === '/login';
  const [authed, setAuthed] = useState(false);

  useEffect(() => {
    if (isLoginPage) {
      return;
    }

    let cancelled = false;

    const validateSession = async () => {
      const token = localStorage.getItem('ems_token') || localStorage.getItem('dams_token');
      if (!token) {
        clearSessionStorage();
        if (!cancelled) {
          setAuthed(false);
          router.replace('/login');
        }
        return;
      }

      try {
        const res = await fetch('/api/auth/me', {
          method: 'GET',
          credentials: 'include',
          headers: {
            Authorization: `Bearer ${token}`,
          },
          cache: 'no-store',
        });

        if (!res.ok) {
          clearSessionStorage();
          if (!cancelled) {
            setAuthed(false);
            router.replace('/login');
          }
          return;
        }

        const data = await res.json();
        if (!data?.success || !data?.user) {
          clearSessionStorage();
          if (!cancelled) {
            setAuthed(false);
            router.replace('/login');
          }
          return;
        }

        localStorage.setItem('ems_user', JSON.stringify(data.user));
        localStorage.setItem('dams_user', JSON.stringify(data.user));
        window.dispatchEvent(new CustomEvent('ems-user-updated', { detail: data.user }));

        if (!cancelled) {
          setAuthed(true);
        }
      } catch {
        // Network error — do not silently authenticate without validation if no valid session
        clearSessionStorage();
        if (!cancelled) {
          setAuthed(false);
          router.replace('/login');
        }
      }
    };

    validateSession();

    return () => {
      cancelled = true;
    };
  }, [pathname, isLoginPage, router]);

  if (isLoginPage) {
    return <>{children}</>;
  }

  if (!authed) {
    return <LogoSpinner fullScreen size="lg" label="Verifying DVLA EMS session..." />;
  }

  return <>{children}</>;
}
