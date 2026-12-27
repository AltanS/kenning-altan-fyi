/** The fake that stands for a provider: each protocol has one, and it speaks as the provider does. */
import { dialectOf, type ProviderId } from '#app/lib/ai/model/port';
import { createFakeChat } from './chat';
import type { FakeProvider } from './fake';
import { createFakeMessages } from './messages';

export function createFakeProvider(provider: ProviderId): FakeProvider {
  return dialectOf(provider).protocol === 'anthropic-messages' ? createFakeMessages() : createFakeChat(provider);
}
