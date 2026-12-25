'use client';
/**
 * Who is signed in. With Clerk keys the app uses Clerk; without them everything works as a guest on this device.
 * The preview bundle replaces this file.
 */
import { ClerkProvider, SignInButton, UserButton, useAuth, useUser } from '@clerk/nextjs';
import { createContext, useContext, useEffect, type ReactNode } from 'react';
import { setTokenSource } from './platform';

export interface Who { ready: boolean; id: string | null; name: string; canSignIn: boolean }
const Ctx = createContext<Who>({ ready: true, id: null, name: '', canSignIn: false });
export const useWho = () => useContext(Ctx);

const KEY = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
/** For automated tests only: a fixed token. The backend still checks it like any other. */
const TEST_TOKEN = process.env.NEXT_PUBLIC_TEST_TOKEN;
const TEST_USER = TEST_TOKEN ? (JSON.parse(atob(TEST_TOKEN.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))) as { sub: string }).sub : '';

function Bridge({ children }: { children: ReactNode }) {
  const { isLoaded, userId, getToken } = useAuth(), { user } = useUser();
  useEffect(() => { setTokenSource(() => getToken()); }, [getToken]);
  return <Ctx.Provider value={{ ready: isLoaded, id: userId ?? null, name: user?.firstName ?? '', canSignIn: true }}>{children}</Ctx.Provider>;
}
export function AuthProvider({ children }: { children: ReactNode }) {
  if (KEY) return <ClerkProvider><Bridge>{children}</Bridge></ClerkProvider>;
  if (TEST_TOKEN) { setTokenSource(async () => TEST_TOKEN); return <Ctx.Provider value={{ ready: true, id: TEST_USER, name: TEST_USER, canSignIn: false }}>{children}</Ctx.Provider>; }
  return children;
}
export function AccountButton({ label }: { label: string }) {
  const who = useWho();
  if (!who.canSignIn || !who.ready) return null;
  return who.id ? <UserButton /> : <SignInButton mode="modal"><button type="button" className="h-10 cursor-pointer rounded-full bg-primary px-4 font-medium text-on-primary">{label}</button></SignInButton>;
}
