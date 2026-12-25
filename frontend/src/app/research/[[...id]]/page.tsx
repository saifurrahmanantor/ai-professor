import type { Metadata } from 'next';
import { Screen } from '@/components/pages';

export const metadata: Metadata = { title: 'Research' };
export default async function Page({ params }: { params: Promise<{ id?: string[] }> }) { return <Screen page="research" id={(await params).id?.[0]} />; }
