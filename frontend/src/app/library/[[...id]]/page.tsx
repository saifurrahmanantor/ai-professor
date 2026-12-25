import type { Metadata } from 'next';
import { Screen } from '@/components/pages';

export const metadata: Metadata = { title: 'PDF library' };
export default async function Page({ params }: { params: Promise<{ id?: string[] }> }) { return <Screen page="library" id={(await params).id?.[0]} />; }
