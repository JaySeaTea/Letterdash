import type { CategoryPack } from './types';

export const BUILTIN_PACKS: CategoryPack[] = [
  {
    id: 'classic-game-night',
    name: 'Classic Game Night',
    description: 'Crowd-pleasing staples for mixed groups and fast rounds.',
    categories: [
      'A boy’s name',
      'A city',
      'Things that are cold',
      'School supplies',
      'Pro sports teams',
      'Insects',
      'Breakfast foods',
      'Furniture',
      'TV shows',
      'Things found in the ocean',
      'Presidents or world leaders',
      'Product names',
      'Vegetables',
      'Countries',
      'Things you throw away',
      'Occupations',
      'Appliances',
      'Cartoon characters',
      'Types of drink',
      'Musical groups',
      'Store names',
      'Things at a football game',
      'Trees',
      'Personality traits',
    ],
  },
  {
    id: 'pop-culture-media',
    name: 'Pop Culture & Media',
    description: 'Movies, music, games, viral moments, and fictional worlds.',
    categories: [
      'Movie titles',
      'Fictional villains',
      '90s or 2000s hits',
      'Video games',
      'Board games',
      'Streaming shows',
      'Superheroes',
      'Song titles',
      'Actors or actresses',
      'Animated films',
      'Podcast or radio topics',
      'Famous duos',
      'Book titles',
      'Music genres',
      'Award-winning artists',
      'Sci-fi or fantasy items',
      'Memorable quotes or catchphrases',
      'Comedy specials or comedians',
    ],
  },
  {
    id: 'food-and-travel',
    name: 'Food & Travel',
    description: 'Dishes, drinks, destinations, and adventures on the road.',
    categories: [
      'Pizza toppings',
      'Ice cream flavors',
      'Street foods',
      'Desserts',
      'Airlines or airports',
      'Tourist attractions',
      'Things you pack in a suitcase',
      'Spices or herbs',
      'Soups or stews',
      'Beach items',
      'Foreign words or phrases',
      'Road trip snacks',
      'National parks or landmarks',
      'Sandwiches',
      'Cocktail or mocktail ingredients',
      'Things found in a hotel room',
      'Fruit',
      'Modes of transportation',
    ],
  },
  {
    id: 'everyday-life',
    name: 'Everyday Life',
    description: 'Things around the house, errands, hobbies, and office banter.',
    categories: [
      'Things in a kitchen drawer',
      'Weekend hobbies',
      'Things that are sticky',
      'Reasons to be late',
      'Items in a medicine cabinet',
      'Office supplies',
      'Things you lose easily',
      'Household chores',
      'Tools in a garage',
      'Things you buy online',
      'Excuses for skipping the gym',
      'Items in a backpack or purse',
      'Things that make noise',
      'Clothing accessories',
      'Smells you love',
      'Things that are round',
      'Apps on your phone',
      'Bad habits',
    ],
  },
  {
    id: 'wildcard-party',
    name: 'Wildcard Party',
    description: 'Playful prompts that reward clever wordplay and alliteration.',
    categories: [
      'Band names that don’t exist yet',
      'Things you shout when surprised',
      'Terrible first date topics',
      'Nickname for a grumpy cat',
      'Things found under the couch',
      'Words that sound funny',
      'Something you shouldn’t microwave',
      'Weird pizza combinations',
      'Superpowers nobody wants',
      'Things that belong in a museum',
      'A candle scent that shouldn’t exist',
      'Reasons to celebrate on a Tuesday',
      'Things you pretend to understand',
      'Villain lair essentials',
      'Items you’d bring to a desert island',
      'Words that rhyme with fun clues',
    ],
  },
];

const CUSTOM_PACKS_STORAGE_KEY = 'letterdash.customPacks.v1';

export function loadCustomPacks(): CategoryPack[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(CUSTOM_PACKS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is CategoryPack =>
          item &&
          typeof item.id === 'string' &&
          typeof item.name === 'string' &&
          Array.isArray(item.categories)
      )
      .map((item) => ({
        ...item,
        description:
          typeof item.description === 'string'
            ? item.description
            : 'Custom saved category list.',
        categories: item.categories
          .map((c) => String(c).trim())
          .filter(Boolean),
        isCustom: true,
      }));
  } catch {
    return [];
  }
}

export function saveCustomPacks(packs: CategoryPack[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      CUSTOM_PACKS_STORAGE_KEY,
      JSON.stringify(packs)
    );
  } catch {
    // Ignore storage quota or private browsing failures.
  }
}

export function pickCategoriesFromPack(
  categories: string[],
  count: number,
  seed?: number
): string[] {
  const cleaned = categories.map((c) => c.trim()).filter(Boolean);
  if (cleaned.length <= count) {
    return cleaned.slice(0, Math.max(1, count));
  }
  const pool = [...cleaned];
  // Fisher-Yates shuffle
  let s = seed ?? Date.now();
  const nextRand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(nextRand() * (i + 1));
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }
  return pool.slice(0, count);
}
