import type { Metadata } from 'next';
import { Screen } from '@/components/pages';

export const metadata: Metadata = { title: 'Progress' };
export default async function Page({ params }: { params: Promise<{ id?: string[] }> }) { return <Screen page="progress" id={(await params).id?.[0]} />; }
