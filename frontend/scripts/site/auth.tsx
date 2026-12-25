/** The static site has no accounts: everyone is a guest and their work stays on their device. */
import type { ReactNode } from 'react';
import type { Who } from '../../src/lib/auth';

export type { Who } from '../../src/lib/auth';
const GUEST: Who = { ready: true, id: null, name: '', canSignIn: false };
export const useWho = (): Who => GUEST;
export const AuthProvider = ({ children }: { children: ReactNode }) => children;
export const AccountButton = (_: { label: string }) => null;
