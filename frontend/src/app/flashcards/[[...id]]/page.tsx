import type { Metadata } from 'next';
import { Screen } from '@/components/pages';

export const metadata: Metadata = { title: 'Flashcards' };
export default async function Page({ params }: { params: Promise<{ id?: string[] }> }) { return <Screen page="flashcards" id={(await params).id?.[0]} />; }
