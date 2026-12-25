/** Clean up model Markdown: accept \( \) and \[ \], and put display mathematics on lines of its own. */
function displayMath(src: string): string {
  let out = '', last = 0;
  for (const m of src.matchAll(/\$\$([\s\S]+?)\$\$/g)) {
    out += src.slice(last, m.index);
    last = m.index + m[0].length;
    const line = out.slice(out.lastIndexOf('\n') + 1), tex = m[1].trim();
    if (line.trimStart().startsWith('|')) { out += `$${tex.replace(/\s*\n\s*/g, ' ')}$`; continue; } // a table cell
    // Inside a list item the formula must keep the item's indent, or the list breaks.
    const marker = line.match(/^\s*(?:[-*+]|\d+[.)])?\s*/)![0], pad = ' '.repeat(marker.length);
    if (!line.trim()) out = out.slice(0, out.length - line.length);
    else if (line === marker) out = `${out.trimEnd()}\n`;
    else out = `${out.trimEnd()}\n\n`;
    out += `${pad}$$\n${pad}${tex.replace(/\s*\n\s*/g, `\n${pad}`)}\n${pad}$$\n`;
    const rest = src.slice(last).match(/^[ \t]*(.?)/)!;
    last += rest[0].length - rest[1].length;
    if (rest[1]) out += pad;
  }
  return out + src.slice(last);
}

export function prepare(src: string, pageLinks = false, live = false): string {
  let s = src.replace(/\\\[([\s\S]+?)\\\]/g, (_, x: string) => `$$${x}$$`).replace(/\\\((.+?)\\\)/g, (_, x: string) => `$${x.trim()}$`);
  if (live) {
    // While text is arriving, hold back a formula that is not finished.
    if ((s.match(/\$\$/g)?.length ?? 0) % 2) s = s.slice(0, s.lastIndexOf('$$'));
    s = s.replace(/\\[([][^\n]*$/, '');
  }
  s = displayMath(s);
  if (pageLinks) s = s.replace(/\[p\. ?(\d+)([^\]\n]*)\](?!\()/g, (_, n: string, rest: string) => `[p. ${n}${rest}](#page-${n})`);
  return s;
}
