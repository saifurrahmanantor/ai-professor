'use client';
/** One table from address to screen, used by the Next.js routes and by the preview bundle. */
import { lazy, Suspense, type ReactNode } from 'react';
import { parseSource } from '@/lib/source';
import { Chat } from './Chat';
import { Home } from './Home';

const L = {
  Voice: lazy(() => import('./Voice').then((m) => ({ default: m.Voice }))), Library: lazy(() => import('./Library').then((m) => ({ default: m.Library }))), DocView: lazy(() => import('./Library').then((m) => ({ default: m.DocView }))),
  Quizzes: lazy(() => import('./Quiz').then((m) => ({ default: m.Quizzes }))), TakeQuiz: lazy(() => import('./Quiz').then((m) => ({ default: m.TakeQuiz }))), Homework: lazy(() => import('./Homework').then((m) => ({ default: m.Homework }))), Problem: lazy(() => import('./Homework').then((m) => ({ default: m.Problem }))),
  Visualize: lazy(() => import('./Visualize').then((m) => ({ default: m.Visualize }))), Decks: lazy(() => import('./Flashcards').then((m) => ({ default: m.Decks }))), DeckView: lazy(() => import('./Flashcards').then((m) => ({ default: m.DeckView }))), Mindmaps: lazy(() => import('./Mindmaps').then((m) => ({ default: m.Mindmaps }))), MapView: lazy(() => import('./Mindmaps').then((m) => ({ default: m.MapView }))),
  Notes: lazy(() => import('./Notes').then((m) => ({ default: m.Notes }))), NoteView: lazy(() => import('./Notes').then((m) => ({ default: m.NoteView }))), Planner: lazy(() => import('./Planner').then((m) => ({ default: m.Planner }))), Progress: lazy(() => import('./Progress').then((m) => ({ default: m.ProgressPage }))), Research: lazy(() => import('./Research').then((m) => ({ default: m.Research }))),
  Groups: lazy(() => import('./Groups').then((m) => ({ default: m.Groups }))), GroupView: lazy(() => import('./Groups').then((m) => ({ default: m.GroupView }))), Settings: lazy(() => import('./Settings').then((m) => ({ default: m.Settings }))),
};
export type PageName = 'home' | 'chat' | 'voice' | 'library' | 'quiz' | 'homework' | 'visualize' | 'research' | 'flashcards' | 'mindmaps' | 'notes' | 'planner' | 'progress' | 'groups' | 'settings';
const SCREENS: Record<PageName, (id?: string) => ReactNode> = {
  home: () => <Home />, chat: (id) => <Chat id={id} />, voice: () => <L.Voice />, library: (id) => (id ? <L.DocView key={id} id={id} /> : <L.Library />),
  quiz: (id) => (!id || parseSource(id) ? <L.Quizzes slug={id} /> : <L.TakeQuiz key={id} id={id} />), homework: (id) => (id ? <L.Problem key={id} id={id} /> : <L.Homework />), visualize: (id) => <L.Visualize tool={id} />, research: () => <L.Research />,
  flashcards: (id) => (!id || parseSource(id) ? <L.Decks key={id} slug={id} /> : <L.DeckView key={id} id={id} />), mindmaps: (id) => (!id || parseSource(id) ? <L.Mindmaps key={id} slug={id} /> : <L.MapView key={id} id={id} />), notes: (id) => (id ? <L.NoteView key={id} id={id} /> : <L.Notes />),
  planner: () => <L.Planner />, progress: () => <L.Progress />, groups: (id) => (id ? <L.GroupView key={id} id={id} /> : <L.Groups />), settings: () => <L.Settings />,
};
export const isPage = (s: string): s is PageName => s in SCREENS;
export function Screen({ page, id }: { page: PageName; id?: string }) { return <Suspense fallback={<div className="h-[60dvh]" />}>{SCREENS[page](id)}</Suspense>; }
