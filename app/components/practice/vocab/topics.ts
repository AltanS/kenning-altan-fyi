/** The topics of the word list, in the order in which a learner needs them. */
import {
  Apple,
  Briefcase,
  Building2,
  Clock,
  HeartPulse,
  House,
  Leaf,
  MessageCircle,
  Palette,
  ShoppingBag,
  Sparkles,
  Users,
  type LucideIcon,
} from 'lucide-react';

import type { TopicId } from '#app/lib/dictionary/contracts';

export const TOPIC_ICONS = {
  'first-words': MessageCircle,
  people: Users,
  home: House,
  food: Apple,
  shopping: ShoppingBag,
  town: Building2,
  time: Clock,
  work: Briefcase,
  body: HeartPulse,
  'free-time': Palette,
  nature: Leaf,
  qualities: Sparkles,
} as const satisfies Record<TopicId, LucideIcon>;

export const TOPICS: readonly TopicId[] = [
  'first-words',
  'people',
  'home',
  'food',
  'shopping',
  'town',
  'time',
  'work',
  'body',
  'free-time',
  'nature',
  'qualities',
];

/** The topic with this id, or null when the word list does not have it. */
export function topicById(named: string | null | undefined): TopicId | null {
  return TOPICS.find((topic) => topic === named) ?? null;
}

/** The topic in the address. null when there is none, or one that the word list does not have. */
export function topicOf(search: URLSearchParams): TopicId | null {
  return topicById(search.get('topic'));
}
