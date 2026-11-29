/**
 * Curated source notes for "Ask about this warning". Paraphrased and checked against each
 * source on 29 Nov 2026. The on-device model only chooses which note fits a question; it
 * never writes text.
 */
export interface Source {
  publisher: string;
  title: string;
  locator: string;
  url: string;
}

export const SOURCES = {
  sc: {
    publisher: 'Securities Commission Malaysia (InvestSmart)',
    title: 'Understanding Investment Risks and Returns',
    locator: 'Starter Kit, section 2.4 (PDF page 12)',
    url: 'https://investsmartsc.my/wp-content/uploads/2020/11/IS-Starter-Kit.pdf',
  },
  finra: {
    publisher: 'FINRA',
    title: 'Concentrate on Concentration Risk',
    locator: 'Investor insights, 15 June 2022',
    url: 'https://syndication.finra.org/content/concentrate-concentration-risk-0',
  },
  cfa: {
    publisher: 'CFA Institute',
    title: 'Portfolio Mathematics',
    locator: '2026 Level I refresher reading',
    url: 'https://www.cfainstitute.org/insights/professional-learning/refresher-readings/2026/portfolio-mathematics',
  },
} satisfies Record<string, Source>;

export type NoteTopic = 'concentration' | 'diversification' | 'volatility' | 'risk';

export interface Note {
  id: string;
  topic: NoteTopic;
  title: string;
  answer: string;
  source: Source;
  /** Example questions used for matching (embedded together with the answer). */
  examples: string[];
  /** Words for the keyword fallback when the model is unavailable. */
  keywords: string[];
}

export const NOTES: readonly Note[] = [
  {
    id: 'concentration-risk',
    topic: 'concentration',
    title: 'What concentration risk means',
    answer:
      'Concentration risk is the chance of bigger losses when a large share of your money sits in one investment, asset class or market segment. It can build up without you choosing it, for example when one holding grows faster than the rest.',
    source: SOURCES.finra,
    examples: [
      'What is concentration risk?',
      'Why is one big holding risky?',
      'Why does this warning matter?',
      'What happens if my largest holding falls?',
    ],
    keywords: ['concentration', 'concentrated', 'big', 'large', 'largest', 'one', 'single', 'holding', 'matter', 'why'],
  },
  {
    id: 'no-fixed-limit',
    topic: 'concentration',
    title: 'Why the limit is an app setting',
    answer:
      'FINRA does not give one percentage that counts as too concentrated. This app uses 40% as a starter setting so you notice when a single holding drives most of the portfolio. It is a prompt to look, not a rule.',
    source: SOURCES.finra,
    examples: ['Why 40 percent?', 'Is 40% a rule?', 'Who decides the limit?', 'What threshold is too concentrated?'],
    keywords: ['40', 'percent', 'limit', 'threshold', 'rule', 'setting', 'decide', 'level'],
  },
  {
    id: 'rebalance',
    topic: 'concentration',
    title: 'Keeping one holding from taking over',
    answer:
      'FINRA suggests diversifying within and across asset classes and rebalancing regularly, so one holding does not quietly grow into most of the portfolio. Looking inside funds you own can also reveal overlap.',
    source: SOURCES.finra,
    examples: ['What can I do about it?', 'How do I reduce concentration?', 'Should I rebalance?', 'What is rebalancing?'],
    keywords: ['reduce', 'rebalance', 'rebalancing', 'fix', 'lower', 'next', 'step', 'action'],
  },
  {
    id: 'diversification',
    topic: 'diversification',
    title: 'What diversification means',
    answer:
      'Diversifying means spreading your money across investments that differ in type, tenure and risk exposure, so one poor result has less effect on the whole. SC’s InvestSmart guide puts it as not putting all your eggs in one basket.',
    source: SOURCES.sc,
    examples: [
      'What is diversification?',
      'How do I spread my risk?',
      'Eggs in one basket?',
      'How many holdings should I have?',
      'Should I put my money in different kinds of investments?',
      'Is it better to own many different stocks and funds?',
    ],
    keywords: ['diversify', 'diversification', 'spread', 'eggs', 'basket', 'different', 'many', 'mix'],
  },
  {
    id: 'investment-risk',
    topic: 'risk',
    title: 'What investment risk is',
    answer:
      'Investment risk is the chance that an investment does not give the outcome you want, such as a share price falling instead of rising. Risk cannot be avoided completely, and higher potential returns usually come with higher risk.',
    source: SOURCES.sc,
    examples: ['What is investment risk?', 'Can I avoid risk?', 'Is higher return worth more risk?', 'Why did my balance fall?'],
    keywords: ['risk', 'avoid', 'lose', 'loss', 'fall', 'return', 'outcome', 'safe'],
  },
  {
    id: 'volatility',
    topic: 'volatility',
    title: 'What volatility measures',
    answer:
      'Volatility describes how much returns swing around their average. Portfolio theory uses the variance of returns, or its square root the standard deviation, as the measure of risk, so bigger swings mean a wider range of short-term outcomes.',
    source: SOURCES.cfa,
    examples: ['What is volatility?', 'What does standard deviation mean?', 'Why do daily swings matter?', 'Is my portfolio volatile?'],
    keywords: ['volatility', 'volatile', 'swing', 'swings', 'standard', 'deviation', 'variance', 'daily', 'up', 'down'],
  },
];

/** Default note for each warning kind (the normal source explanation). */
export const DEFAULT_NOTE: Record<'concentration' | 'volatility' | 'drawdown', string> = {
  concentration: 'concentration-risk',
  volatility: 'volatility',
  drawdown: 'investment-risk',
};

export const noteById = (id: string) => NOTES.find((n) => n.id === id)!;

/** Texts to embed, with the note each belongs to. */
export function embeddingTexts(): { noteId: string; text: string }[] {
  return NOTES.flatMap((n) => [
    { noteId: n.id, text: `${n.title}. ${n.answer}` },
    ...n.examples.map((e) => ({ noteId: n.id, text: e })),
  ]);
}

export const dot = (a: readonly number[], b: readonly number[]) => a.reduce((s, x, i) => s + x * b[i], 0);

/** Minimum cosine similarity for a confident match (vectors are normalised). */
export const MATCH_THRESHOLD = 0.35;

/** Best note for a question vector, using the highest similarity per note. */
export function bestNote(
  question: readonly number[],
  vectors: readonly { noteId: string; vector: readonly number[] }[],
): { noteId: string; score: number } | null {
  const best = new Map<string, number>();
  for (const v of vectors) {
    const s = dot(question, v.vector);
    if (s > (best.get(v.noteId) ?? -Infinity)) best.set(v.noteId, s);
  }
  let top: { noteId: string; score: number } | null = null;
  best.forEach((score, noteId) => {
    if (!top || score > top.score) top = { noteId, score };
  });
  return top;
}

/** Fallback without the model: the note with the most matching keywords, or null if none match. */
export function keywordNote(question: string): string | null {
  const words = new Set(question.toLowerCase().match(/[a-z0-9]+/g) ?? []);
  let topId: string | null = null;
  let topScore = 0;
  for (const n of NOTES) {
    const score = n.keywords.filter((k) => words.has(k)).length;
    if (score > topScore) {
      topScore = score;
      topId = n.id;
    }
  }
  return topId;
}
