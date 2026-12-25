/**
 * Read JSON written by a language model. The usual trouble is LaTeX: a model may write "\frac" with one
 * backslash, which JSON reads as a form feed followed by "rac", so commands are doubled before parsing.
 */
const AFTER: Record<string, RegExp> = {
  b: /^(eta|ar|inom|egin|oldsymbol|ig|igl|igr|igg|mod|f|ullet|ot|ecause|ox|oxed|mathbb)(?![a-z])/,
  f: /^(rac|orall|lat|box)(?![a-z])/,
  n: /^(u|abla|eq|e(?!\.)|ot|otin|mid|eg|olimits|onumber|parallel|ewline|leq|geq)(?![a-z])/,
  r: /^(ho|ight|angle|ightarrow|m|e|floor|ceil|oot|brace|ightharpoonup)(?![a-z])/,
  t: /^(heta|imes|o|ext|extbf|extit|an|anh|frac|op|au|ilde|riangle|riangleq|herefore|hickspace|ag|binom)(?![a-z])/,
};
export function fixEscapes(src: string): string {
  let out = '';
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (c !== '\\') { out += c; continue; }
    const n = src[i + 1] ?? '';
    if (n === '\\' || n === '"' || n === '/') { out += c + n; i++; continue; }
    if (n === 'u' && /^[0-9a-fA-F]{4}/.test(src.slice(i + 2, i + 6))) { out += c; continue; }
    if (n in AFTER && !AFTER[n].test(src.slice(i + 2, i + 20))) { out += c; continue; }
    out += '\\\\';
  }
  return out;
}

export function parseModelJson(text: string): unknown {
  const body = text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1);
  if (!body) throw new Error('The answer held no data');
  const fixed = fixEscapes(body);
  try { return JSON.parse(fixed); } catch {
    // Real line breaks inside strings and trailing commas are the next most common slips.
    let inside = false, out = '';
    for (let i = 0; i < fixed.length; i++) {
      const c = fixed[i];
      if (c === '\\') { out += c + (fixed[++i] ?? ''); continue; }
      if (c === '"') inside = !inside;
      out += inside && c === '\n' ? '\\n' : inside && c === '\t' ? '\\t' : inside && c === '\r' ? '' : c;
    }
    return JSON.parse(out.replace(/,(\s*[}\]])/g, '$1'));
  }
}
