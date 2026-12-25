/** Tidy left-to-right tree layout for mind maps, without measuring text on screen. */
import type { MindNode } from './types';

export interface Placed { path: string; label: string; lines: string[]; x: number; y: number; w: number; h: number; depth: number; branch: number; kids: number; hidden: number; from?: [number, number] }
function wrap(s: string, max = 24): string[] {
  const out: string[] = [];
  for (const w of s.split(/\s+/)) { const last = out[out.length - 1]; if (last !== undefined && last.length + w.length < max) out[out.length - 1] = `${last} ${w}`; else out.push(w); }
  return out;
}
const count = (n: MindNode): number => (n.children ?? []).reduce((s, c) => s + 1 + count(c), 0);

export function layout(root: MindNode, folded: Set<string>): { nodes: Placed[]; w: number; h: number } {
  const nodes: Placed[] = [], GAP = 14, COL = 56, colW: number[] = [];
  const size = (n: MindNode, depth: number) => { const lines = wrap(n.label); return { lines, w: Math.ceil(Math.max(...lines.map((l) => [...l].length)) * (depth === 0 ? 10.5 : 9.2) + 28), h: lines.length * 20 + 18 }; };
  const widths = (n: MindNode, path: string, d: number) => { colW[d] = Math.max(colW[d] ?? 0, size(n, d).w); if (!folded.has(path)) n.children?.forEach((c, i) => widths(c, `${path}.${i}`, d + 1)); };
  widths(root, '0', 0);
  const colX = colW.map((_, d) => 12 + colW.slice(0, d).reduce((s, w) => s + w + COL, 0));
  let y = 12;
  const place = (n: MindNode, path: string, depth: number, branch: number): Placed => {
    const s = size(n, depth), me: Placed = { path, label: n.label, ...s, x: colX[depth], y: 0, depth, branch, kids: n.children?.length ?? 0, hidden: folded.has(path) ? count(n) : 0 };
    nodes.push(me);
    const kids = folded.has(path) ? [] : (n.children ?? []).map((c, i) => place(c, `${path}.${i}`, depth + 1, depth === 0 ? i : branch));
    if (kids.length) me.y = (kids[0].y + kids[kids.length - 1].y) / 2; else { me.y = y + s.h / 2; y += s.h + GAP; }
    for (const k of kids) k.from = [me.x + me.w, me.y];
    return me;
  };
  place(root, '0', 0, 0);
  // One child: the parent box may be taller than what is below it.
  const lift = Math.max(0, 12 - Math.min(...nodes.map((k) => k.y - k.h / 2)));
  if (lift) for (const k of nodes) { k.y += lift; if (k.from) k.from[1] += lift; }
  return { nodes, w: Math.max(...nodes.map((k) => k.x + k.w)) + 44, h: Math.max(...nodes.map((k) => k.y + k.h / 2)) + 12 };
}
/** Replace the node at a path such as "0.2.1". Returning null deletes it. */
export function updateAt(n: MindNode, path: string, f: (n: MindNode) => MindNode | null): MindNode | null {
  const rest = path.split('.').slice(1);
  if (!rest.length) return f(n);
  const i = +rest[0], kids = (n.children ?? []).flatMap((c, k) => { if (k !== i) return [c]; const r = updateAt(c, rest.join('.'), f); return r ? [r] : []; });
  return kids.length ? { ...n, children: kids } : { label: n.label };
}
