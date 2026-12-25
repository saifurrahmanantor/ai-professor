/** In the preview the viewer's claude.ai account keeps their data, without a sign-in step. */
import type { ReactNode } from 'react';
import type { Who } from '../../src/lib/auth';
import { userId } from './platform';

export type { Who } from '../../src/lib/auth';
export const useWho = (): Who => ({ ready: true, id: userId, name: '', canSignIn: false });
export const AuthProvider = ({ children }: { children: ReactNode }) => children;
export const AccountButton = (_: { label: string }) => null;
