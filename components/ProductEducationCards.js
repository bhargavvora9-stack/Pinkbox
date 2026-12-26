import Link from 'next/link';
import {
  BadgeCheck,
  CheckCircle2,
  Droplets,
  Feather,
  Heart,
  Leaf,
  Ruler,
  ShieldCheck,
  Sparkles,
  Timer,
  Wind,
} from 'lucide-react';

function matches(text, pattern) {
  return pattern.test(text);
}

function diaperHighlights(text) {
  const items = [
    {
      pattern: /soft cottony|cottony material|soft-feel|soft feel/i,
      title: 'Soft cottony feel',
      body: 'A soft-feel material for comfortable everyday baby care.',
      Icon: Leaf,
    },
    {
      pattern: /super-absorbent core|absorbent core/i,
      title: 'Absorbent core',
      body: 'Designed to draw moisture into the core during use.',
      Icon: Droplets,
    },
    {
      pattern: /wetness|change indicator/i,
      title: 'Wetness indicator',
      body: 'A helpful visual cue for caregivers to check the diaper.',
      Icon: Sparkles,
    },
    {
      pattern: /anti-leak guard|leak guard/i,
      title: 'Anti-leak guard',
      body: 'Designed to help contain leaks around the diaper edges.',
      Icon: ShieldCheck,
    },
    {
      pattern: /breathable material|breathable/i,
      title: 'Breathable material',
      body: 'Material designed to support airflow during everyday wear.',
      Icon: Wind,
    },
    {
      pattern: /antibacterial layer/i,
      title: 'Antibacterial layer',
      body: 'An additional hygiene feature listed for this product range.',
      Icon: BadgeCheck,
    },
  ];
  return items.filter((item) => matches(text, item.pattern)).slice(0, 4);
}

function padHighlights(text) {
  const items = [
    {
      pattern: /cottony-soft|cottony|soft-feel|soft feel/i,
      title: 'Soft-feel cover',
      body: 'A soft-feel surface for comfortable period care.',
      Icon: Leaf,
    },
    {
      pattern: /dry-net|dry cover|dry cover/i,
      title: 'Dry cover',
      body: 'Designed to help the top surface feel drier between changes.',
      Icon: Wind,
    },
    {
      pattern: /gel technolog|sap|absorbent core|absorbent channel|absorbent channels/i,
      title: 'Absorbent core',
      body: 'Absorbent materials and channels help take in menstrual flow.',
      Icon: Droplets,
    },
    {
      pattern: /wings|long wings/i,
      title: 'Wings for a secure fit',
      body: 'Side wings wrap around underwear to help keep the pad in place.',
      Icon: Feather,
    },
    {
      pattern: /odou?r-control|odou?r control|odou?r-control system|fresh/i,
      title: 'Odour-control feature',
      body: 'A product feature designed to help control unwanted odour.',
      Icon: Sparkles,
    },
    {
      pattern: /leak-lock|leak lock|leak guard|leakage/i,
      title: 'Leak-control design',
      body: 'Designed to help reduce side leaks when fitted correctly.',
      Icon: ShieldCheck,
    },
  ];
  return items.filter((item) => matches(text, item.pattern)).slice(0, 4);
}

function CareIllustration({ type }) {
  if (type === 'diaper') {
    return (
      <svg viewBox="0 0 260 190" className="h-auto w-full max-w-[260px]" role="img" aria-label="Illustration of a baby diaper">
        <circle cx="130" cy="93" r="83" fill="#fce7ef" />
        <path d="M66 43 Q130 65 194 43 L181 135 Q130 174 79 135 Z" fill="#fff" stroke="#d9295f" strokeWidth="3" strokeLinejoin="round" />
        <path d="M66 43 Q130 69 194 43" fill="none" stroke="#e6a3ba" strokeWidth="3" />
        <path d="M78 73 L182 73 L167 128 Q130 151 93 128 Z" fill="#ffe7ef" stroke="#d9295f" strokeWidth="2.5" strokeLinejoin="round" />
        <path d="M78 73 L96 95 L112 88 L130 105 L148 88 L164 95 L182 73" fill="none" stroke="#d9295f" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M104 119 Q130 131 156 119" fill="none" stroke="#d98aa6" strokeWidth="3" strokeLinecap="round" />
        <path d="M44 87 Q35 91 39 101 M216 87 Q225 91 221 101" fill="none" stroke="#d9295f" strokeWidth="3" strokeLinecap="round" />
        <circle cx="130" cy="27" r="5" fill="#d9295f" opacity=".35" />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 260 190" className="h-auto w-full max-w-[260px]" role="img" aria-label="Illustration of a sanitary pad">
      <circle cx="130" cy="94" r="83" fill="#fce7ef" />
      <path d="M130 28 C112 28 107 53 96 69 C84 86 72 99 76 128 C80 153 101 167 130 170 C159 167 180 153 184 128 C188 99 176 86 164 69 C153 53 148 28 130 28 Z" fill="#fff" stroke="#d9295f" strokeWidth="3" />
      <path d="M100 72 Q130 89 160 72 M85 108 Q130 128 175 108 M98 143 Q130 156 162 143" fill="none" stroke="#e6a3ba" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M130 16 V175" stroke="#d9295f" strokeWidth="1.7" strokeDasharray="4 5" opacity=".65" />
      <path d="M122 24 L130 15 L138 24 M122 167 L130 176 L138 167" fill="none" stroke="#d9295f" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export default function ProductEducationCards({ categorySlugs = [], product = {} }) {
  const categories = Array.isArray(categorySlugs) ? categorySlugs : [];
  const text = [product.title, product.short_description, product.description].filter(Boolean).join(' ').toLowerCase();
  const isDiaper = categories.includes('baby-diapers');
  const isPad = categories.includes('sanitary-pads');
  if (!isDiaper && !isPad) return null;

  const type = isDiaper ? 'diaper' : 'pad';
  const highlights = isDiaper ? diaperHighlights(text) : padHighlights(text);
  const cards = isDiaper
    ? [
        {
          number: '01',
          title: 'Choose the right size',
          body: 'Start with your baby’s current weight and follow the size range printed on this exact pack. Age is only a guide; the pack label and fit matter most.',
          Icon: Ruler,
        },
        {
          number: '02',
          title: 'Check the fit',
          body: 'The waist should feel secure without digging in. Leg cuffs should sit close to the thighs without leaving deep marks or visible gaps.',
          Icon: CheckCircle2,
        },
        {
          number: '03',
          title: 'Change and care',
          body: 'Check often and change promptly when wet or soiled, especially after a bowel movement. Clean gently and pat the skin dry before putting on a fresh diaper.',
          Icon: Timer,
        },
      ]
    : [
        {
          number: '01',
          title: 'Choose length and coverage',
          body: 'Compare the size, length and coverage printed on the pack. Choose a style that feels comfortable for your flow and the time you plan to wear it.',
          Icon: Ruler,
        },
        {
          number: '02',
          title: 'Apply it correctly',
          body: 'Peel away the backing, place the adhesive side on the centre of your underwear and fold the wings around the sides when present.',
          Icon: CheckCircle2,
        },
        {
          number: '03',
          title: 'Change and dispose',
          body: 'Change regularly and sooner when the pad feels full, damp or uncomfortable. Wrap the used pad and place it in a bin; do not flush it.',
          Icon: Heart,
        },
      ];

  return (
    <section className="mt-14" aria-label={isDiaper ? 'Baby diaper fit and care guide' : 'Sanitary pad use and care guide'}>
      <div className="relative isolate overflow-hidden rounded-[2rem] border border-[#d9295f]/15 bg-gradient-to-br from-[#fff3f7] via-white to-[#f8f3ff] p-5 shadow-[0_18px_60px_rgba(217,41,95,0.07)] dark:from-[#2b1720] dark:via-background dark:to-[#20182a] sm:p-8">
        <div className="pointer-events-none absolute -right-12 -top-16 h-52 w-52 rounded-full bg-[#d9295f]/10 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-16 left-1/3 h-40 w-40 rounded-full bg-fuchsia-300/15 blur-3xl" />
        <div className="relative grid items-center gap-4 md:grid-cols-[1.15fr_0.85fr]">
          <div>
            <span className="inline-flex rounded-full border border-[#d9295f]/20 bg-white/75 px-3 py-1 text-[10px] font-extrabold uppercase tracking-[0.2em] text-[#d9295f] dark:bg-black/20">
              PinkBox care guide
            </span>
            <h2 className="mt-4 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
              {isDiaper ? 'A comfortable fit for everyday baby care' : 'Comfort, coverage and confident period care'}
            </h2>
            <p className="mt-3 max-w-2xl text-sm leading-7 text-slate-600 dark:text-slate-300">
              {isDiaper
                ? 'A few simple checks can help you choose the right pack, get a comfortable fit and care for your baby’s skin.'
                : 'Understand the product features and simple use steps before choosing the pad that suits your needs.'}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              {(isDiaper ? ['Size & fit', 'Absorbent core', 'Daily care'] : ['Length & coverage', 'Fit & wings', 'Hygiene routine']).map((tag) => (
                <span key={tag} className="rounded-full border border-[#d9295f]/15 bg-white/75 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:bg-black/20 dark:text-slate-200">
                  {tag}
                </span>
              ))}
            </div>
            <Link
              href={isDiaper ? '/pages/baby-diaper-size-guide' : '/blog/how-to-choose-the-right-sanitary-pads'}
              className="mt-5 inline-flex items-center gap-2 text-sm font-bold text-[#d9295f] underline underline-offset-4"
            >
              {isDiaper ? 'Read the full diaper size guide' : 'Read the full sanitary pad guide'} <span aria-hidden="true">→</span>
            </Link>
          </div>
          <div className="mx-auto flex w-full max-w-[300px] items-center justify-center rounded-[1.6rem] border border-white/80 bg-white/75 p-4 shadow-sm dark:border-white/10 dark:bg-black/20">
            <div className="w-full">
              <CareIllustration type={type} />
              <p className="mt-1 text-center text-[10px] font-extrabold uppercase tracking-[0.2em] text-[#d9295f]">
                {isDiaper ? 'Size · fit · care' : 'Length · fit · use'}
              </p>
            </div>
          </div>
        </div>
      </div>

      <div className="mt-4 grid gap-3 md:grid-cols-3">
        {cards.map(({ number, title, body, Icon }) => (
          <article key={number} className="rounded-2xl border border-[#d9295f]/15 bg-card p-5 shadow-sm">
            <div className="flex items-center justify-between gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#d9295f]/10 text-[#d9295f]">
                <Icon className="h-5 w-5" aria-hidden="true" />
              </span>
              <span className="rounded-lg bg-[#d9295f]/10 px-2 py-1 text-[11px] font-bold text-[#d9295f]">{number}</span>
            </div>
            <h3 className="mt-4 text-base font-bold text-foreground">{title}</h3>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">{body}</p>
          </article>
        ))}
      </div>

      {highlights.length > 0 && (
        <div className="mt-5 rounded-2xl border border-border bg-card p-5 sm:p-6">
          <div className="flex items-center gap-2">
            <BadgeCheck className="h-5 w-5 text-primary" aria-hidden="true" />
            <h3 className="text-lg font-bold text-foreground">Product highlights</h3>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {highlights.map(({ title, body, Icon }) => (
              <div key={title} className="rounded-xl bg-muted/50 p-4">
                <Icon className="h-5 w-5 text-primary" aria-hidden="true" />
                <h4 className="mt-2 text-sm font-bold text-foreground">{title}</h4>
                <p className="mt-1 text-xs leading-5 text-muted-foreground">{body}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
