import { trail, type Position } from './journey.ts'

function site<K extends string>(
  id: number,
  s: number,
  offset: number,
  kind: K,
  wait: number,
  title: string,
  note: string,
) {
  return { id, x: trail(id, s) + offset, s, kind, wait, entry: [title, note] }
}
export const sites = [
  site(
    0,
    22,
    10,
    'calf',
    1,
    'In her shadow',
    'A calf hid beneath one enormous ear. It lifted its trunk to greet me.',
  ),
  site(
    2,
    146,
    -11,
    'embers',
    2,
    'The shape of a sound',
    'When the whistling stopped, the lights remembered the shape of a giraffe.',
  ),
  site(
    4,
    111,
    12,
    'satellite',
    1.6,
    'The moon below',
    'The little moon has the same rings as the one above the marsh.',
  ),
  site(
    6,
    65,
    12,
    'twins',
    2,
    'A thread between worlds',
    'Two trunks reached out. The space between them filled with stars.',
  ),
  site(8, 68, -10, 'ancestry', 2.5, 'An old friend', 'I knew those ears. The calf had come all this way.'),
  site(0, 69, -10, 'wings', 0, 'A handful of sun', 'What looked like fallen leaves took flight together.'),
  site(
    2,
    90,
    10,
    'eyes',
    1.5,
    'Between the thorns',
    'I counted six pairs of eyes. The last pair blinked when I did.',
  ),
  site(
    4,
    46,
    11,
    'lotus',
    1.5,
    'Moon cups',
    'The petals opened without a sound. Each one held a little tide of stars.',
  ),
  site(
    4,
    172,
    -11,
    'nursery',
    0,
    'The nursery',
    'The little ones swim just above the surface. Their shadows go much deeper.',
  ),
  site(
    6,
    44,
    -11,
    'stones',
    1,
    'Neither here nor there',
    'For a few breaths the stones forgot which way to fall.',
  ),
  site(6, 159, 11, 'spiral', 0, 'A second migration', 'Two flights of moths met halfway between the plains.'),
  site(8, 44, 11, 'choir', 2, 'A quiet choir', 'When I held still, the flowers lit one another in turn.'),
  site(
    8,
    128,
    -11,
    'mother',
    1.5,
    'The long shadow',
    'I recognised the markings from the nursery. I never imagined how large they grew.',
  ),
]
export const groveSite = { x: -12, s: 55, noteSpacing: 0.58 }

export const finds = [
  ['A borrowed sky', 'The pool holds stars in broad daylight.'],
  ['A broken circle', 'The stones face the same patch of empty grass.'],
  ['The listening trees', 'They only sing when something is approaching.'],
  ['The little sleeper', 'The calf’s light rises and falls with its breath.'],
  ['Still water', 'When I stopped walking, the marsh came to me.'],
  ['The drifters', 'Their bells open in time with the ripples below.'],
  ['The other side', 'For a moment, I walked above my own footprints.'],
  ['Upstream', 'Even the smallest drops have somewhere to go.'],
  ['A shared pulse', 'The light beneath the bark keeps time with the herd.'],
  ['The first seed', 'I know this pool. This time I recognise the stars.'],
  ...sites.map((site) => site.entry),
]
export function discovery({ id, x, s }: Position, still: number) {
  const near = (a: number, b: number, r: number) => Math.hypot(x - a, s - b) < r
  if (id === 0 && near(-11, 41, 6.8)) return 0
  if (id === 0 && near(15, 98, 4)) return 1
  if (id === 2 && near(groveSite.x, groveSite.s, 4)) return 2
  if (id === 2 && near(14, 120, 5)) return 3
  if (id === 4 && near(-10, 84, 7) && still > 3) return 4
  if (id === 4 && near(14, 143, 5)) return 5
  if (id === 6 && near(-14, 82, 2)) return 6
  if (id === 6 && near(14, 120, 4)) return 7
  if (id === 8 && near(-11, 91, 4)) return 8
  if (id === 10 && near(-11, 41, 6.7)) return 9
  const site = sites.findIndex((site) => site.id === id && near(site.x, site.s, 5) && still >= site.wait)
  return site < 0 ? -1 : finds.length - sites.length + site
}
