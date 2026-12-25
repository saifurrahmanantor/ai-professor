/** The shape of everything a student owns. Each entry is stored and synced as one item. */
export type Level = 'beginner' | 'undergraduate' | 'graduate' | 'research';
export type UiLang = 'en' | 'bn';

export interface Profile {
  name: string; field: string; level: Level; language: string; uiLang: UiLang;
  /** What the professor remembers between conversations. The student can edit it. */
  notes: string[]; remember: boolean;
  dailyMinutes: number; voiceRate: number; remindAt: string;
}
export interface ChatMessage { role: 'user' | 'assistant'; content: string; at: number; images?: string[]; cut?: boolean }
export interface Conversation { title: string; messages: ChatMessage[]; docId?: string; about?: string; remembered: number; createdAt: number }
export interface Note { title: string; body: string; docId?: string; createdAt: number }
export interface Card { id: string; front: string; back: string; due: string; interval: number; ease: number; reps: number; lapses: number }
export interface Deck { title: string; cards: Card[]; createdAt: number }

export type Question = { topic: string; q: string; explain: string } & (
  | { type: 'mcq'; options: string[]; answer: number }
  | { type: 'truefalse'; answer: boolean }
  | { type: 'numerical'; answer: number; tolerance: number; unit: string }
  | { type: 'short' | 'long'; answer: string; rubric: string[] });
export interface Grade { score: number; feedback?: string }
export interface Quiz { title: string; questions: Question[]; answers: Record<number, string>; grades: Record<number, Grade>; finishedAt: number; score: number; seconds: number; createdAt: number }

/** a and b count recent evidence for and against the student knowing the topic. */
export interface Topic { name: string; subject: string; a: number; b: number; seenAt: number; done: boolean }
export interface Day { date: string; seconds: number; xp: number; counts: Partial<Record<Activity, number>> }
export type Activity = 'question' | 'quiz' | 'correct' | 'card' | 'homework' | 'note' | 'document' | 'figure';
export interface PlanEvent { title: string; type: 'study' | 'deadline' | 'exam'; date: string; time: string; minutes: number; topic?: string; note?: string; done?: boolean; planId?: string }
export interface Goal { text: string; metric: 'minutes' | 'quizzes' | 'topics' | 'own'; target: number; done: boolean; createdAt: number }
export interface MindNode { label: string; children?: MindNode[] }
export interface Mindmap { title: string; root: MindNode; createdAt: number }
export interface Formula { name: string; tex: string; meaning: string; page: number }
export interface Citation { type: 'article' | 'inproceedings' | 'book' | 'misc'; title: string; authors: string[]; year: string; venue: string; volume: string; number: string; pages: string; publisher: string; doi: string; arxiv: string }
export interface Doc {
  title: string; pageCount: number; outline: { level: number; title: string; page: number }[]; paper: boolean; scanned: boolean; uploaded: boolean; createdAt: number;
  formulas?: Formula[]; citation?: Citation; summary?: string; equations?: string;
}
export interface Solution { unclear: string; problem: string; topic: string; hints: string[]; steps: { title: string; work: string; why: string }[]; answer: string; check: string }
export interface Homework { problem: string; image?: string; solution?: Solution; hints: number; steps: number; showAnswer: boolean; feedback?: string; similar?: { q: string; hint: string; answer: string }[]; finished?: boolean; createdAt: number }
export interface Review { title: string; type: 'review' | 'compare'; docIds: string[]; body: string; createdAt: number }

export interface Kinds {
  profile: Profile; conversation: Conversation; note: Note; deck: Deck; quiz: Quiz; topic: Topic; day: Day; event: PlanEvent;
  goal: Goal; mindmap: Mindmap; doc: Doc; homework: Homework; review: Review;
}
export type Kind = keyof Kinds;
export interface Item<K extends Kind = Kind> { kind: K; id: string; data: Kinds[K]; updatedAt: number; deleted?: boolean; dirty?: boolean }
