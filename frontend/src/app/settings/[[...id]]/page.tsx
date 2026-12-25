import type { Metadata } from 'next';
import { Screen } from '@/components/pages';

export const metadata: Metadata = { title: 'Settings' };
export default async function Page({ params }: { params: Promise<{ id?: string[] }> }) { return <Screen page="settings" id={(await params).id?.[0]} />; }
