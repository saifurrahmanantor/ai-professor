'use client';
/** Markdown with mathematics, interactive figures and page links. Raw HTML in the text is never rendered. */
import { lazy, memo, Suspense, useMemo } from 'react';
import Markdown, { type Components } from 'react-markdown';
import rehypeKatex from 'rehype-katex';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import { useT } from '@/lib/i18n';
import { prepare } from '@/lib/markdown';
import { vizSpec } from '@/lib/schemas';
import { cn } from '@/lib/utils';

const Viz = lazy(() => import('../viz/Viz').then((m) => ({ default: m.Viz })));

function Figure({ src }: { src: string }) {
  const { t } = useT();
  const spec = useMemo(() => { try { const r = vizSpec.safeParse(JSON.parse(src)); return r.success ? r.data : null; } catch { return null; } }, [src]);
  if (!spec) return <figure className="mb-3 rounded-2xl bg-input px-4 py-3 text-muted">{t(src.trim().endsWith('}') ? 'This figure could not be drawn.' : 'Preparing a figure…')}</figure>;
  return <figure className="mb-3 rounded-2xl border border-border bg-card p-3"><Suspense fallback={<div className="grid h-72 place-items-center text-muted">{t('Preparing a figure…')}</div>}><Viz spec={spec} compact /></Suspense></figure>;
}

export const Prose = memo(function Prose({ children, className, onPage, live }: { children: string; className?: string; onPage?: (n: number) => void; live?: boolean }) {
  const text = useMemo(() => prepare(children, !!onPage, live), [children, onPage, live]);
  const components = useMemo<Components>(() => ({
    pre: ({ children: c }) => {
      const code = (c as { props?: { className?: string; children?: unknown } } | undefined)?.props;
      return code?.className === 'language-viz' ? <Figure src={String(code.children)} /> : <pre>{c}</pre>;
    },
    table: ({ children: c }) => <div className="table"><table>{c}</table></div>,
    img: () => null,
    a: ({ href, children: c }) => {
      const page = href?.match(/^#page-(\d+)$/);
      if (page && onPage) return <button type="button" onClick={() => onPage(+page[1])} className="num mx-0.5 rounded-md bg-input px-1.5 text-[0.88em] text-secondary underline-offset-2 hover:underline">{c}</button>;
      return <a href={href} target="_blank" rel="noopener noreferrer">{c}</a>;
    },
  }), [onPage]);
  return <div dir="auto" className={cn('prose', live && 'typing', className)}><Markdown remarkPlugins={[[remarkGfm, { singleTilde: false }], remarkMath]} rehypePlugins={[[rehypeKatex, { throwOnError: false, strict: 'ignore', errorColor: 'currentColor' }]]} components={components}>{text}</Markdown></div>;
});
