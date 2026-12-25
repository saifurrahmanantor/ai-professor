/** Turn Markdown and LaTeX into words a voice can read, in English or Bangla. */
const EN = { over: ' over ', root: ' the square root of ', int: ' the integral of ', sum: ' the sum of ', sq: ' squared', cube: ' cubed', pow: ' to the power ', times: ' times ', approx: ' is approximately ', le: ' is at most ', ge: ' is at least ', ne: ' is not equal to ', to: ' tends to ', inf: ' infinity ', pm: ' plus or minus ', eq: ' equals ', prime: ' prime ', minus: ' minus ', plus: ' plus ', lim: ' the limit ', d: ' the partial derivative ' };
const BN: typeof EN = { over: ' ভাগ ', root: ' বর্গমূল ', int: ' যোগজ ', sum: ' সমষ্টি ', sq: ' স্কয়ার', cube: ' কিউব', pow: ' এর ঘাত ', times: ' গুণ ', approx: ' প্রায় সমান ', le: ' ছোট বা সমান ', ge: ' বড় বা সমান ', ne: ' সমান নয় ', to: ' এর দিকে যায় ', inf: ' অসীম ', pm: ' যোগ অথবা বিয়োগ ', eq: ' সমান ', prime: ' প্রাইম ', minus: ' বিয়োগ ', plus: ' যোগ ', lim: ' সীমা ', d: ' আংশিক অন্তরজ ' };

function math(t: string, w: typeof EN): string {
  const rules: [RegExp, string][] = [
    [/\\(begin|end)\{[^}]*\}(\{[^}]*\})?/g, ' '], [/\\(text|mathbf|mathrm|mathbb|mathcal|operatorname|vec|hat|bar|boldsymbol)\s*\{([^{}]*)\}/g, ' $2 '],
    [/\\[dt]?frac\{([^{}]*)\}\{([^{}]*)\}/g, ` $1${w.over}$2 `], [/\\sqrt\{([^{}]*)\}/g, `${w.root}$1 `], [/\\int/g, w.int], [/\\sum/g, w.sum], [/\\lim/g, w.lim], [/\\partial/g, w.d],
    [/\^\{?2\}?(?![0-9])/g, w.sq], [/\^\{?3\}?(?![0-9])/g, w.cube], [/\^\{([^{}]*)\}/g, `${w.pow}$1 `], [/\^(\w)/g, `${w.pow}$1 `], [/_\{([^{}]*)\}/g, ' $1 '], [/_(\w)/g, ' $1 '],
    [/\\(cdot|times)/g, w.times], [/\\approx/g, w.approx], [/\\(leq?)(?![a-z])/g, w.le], [/\\(geq?)(?![a-z])/g, w.ge], [/\\(neq?)(?![a-z])/g, w.ne], [/\\(to|rightarrow)(?![a-z])/g, w.to], [/\\infty/g, w.inf], [/\\pm/g, w.pm],
    [/=/g, w.eq], [/([\w)])'/g, `$1${w.prime}`], [/-/g, w.minus], [/\+/g, w.plus], [/\\(left|right|quad|qquad|displaystyle|,|;|!|:)/g, ' '], [/\\([a-zA-Z]+)/g, ' $1 '], [/[{}\\&$]/g, ' '],
  ];
  return rules.reduce((s, [r, x]) => s.replace(r, x), t);
}
export function speakable(md: string, lang: string): string {
  const w = lang.startsWith('bn') ? BN : EN, stop = lang.startsWith('bn') ? '।' : '.';
  return md.replace(/```[\s\S]*?(```|$)/g, ' ').replace(/\[p\. ?\d+(?:[-–, ]+\d+)*\]/g, ' ')
    .replace(/\\\[([\s\S]+?)\\\]/g, '$$$$$1$$$$').replace(/\\\(([\s\S]+?)\\\)/g, '$$$1$$')
    .replace(/\$\$([\s\S]+?)\$\$/g, (_, t: string) => ` ${math(t, w)}${stop} `).replace(/\$([^$\n]+)\$/g, (_, t: string) => ` ${math(t, w)} `)
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/^\s*(#+|[-*+]|>|\|)\s*/gm, '').replace(/[|#*`_~]/g, ' ')
    .replace(/([^.!?।:\s])\s*\n+/g, `$1${stop} `).replace(/\s+/g, ' ').replace(/ ([.,;:!?।])/g, '$1').trim();
}
/** Pieces short enough for a browser voice, cut at sentence ends. */
export function speechParts(text: string, max = 200): string[] {
  const out: string[] = [];
  for (const s of text.match(/[^.!?।؟]+(?:[.!?।؟](?!\d))*|[.!?।؟]+/g) ?? []) {
    const last = out[out.length - 1];
    if (last && last.length + s.length <= max) out[out.length - 1] += s; else out.push(s);
  }
  return out.flatMap((s) => (s.length <= max * 1.5 ? [s] : s.match(new RegExp(`.{1,${max}}(?:\\s|$)|.{1,${max}}`, 'g')) ?? [])).map((s) => s.trim()).filter(Boolean);
}
