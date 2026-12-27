/**
 * What a reader sees or runs in Kenning, who made it, and under which licence.
 * The page `/attribution` draws it.
 *
 * WRITTEN HERE AND NOT READ FROM A DATABASE. Everything on this list ships with the
 * app or with its packs, so it changes with a release. `source-credits.test.ts`
 * compares it with the packs, the models that Settings offers, and the fonts, so a
 * new one of any of them fails there.
 *
 * THE NAMES STAY AS THEIR MAKERS WRITE THEM, in every language. The words around
 * them are in `legal.json`, under `sources`.
 */
export interface SourceCredit {
  /** The anchor on the page, and the name of its text in `legal.json`. */
  id: 'content' | 'sentences' | 'translator' | 'deviceModel' | 'litert' | 'wllama' | 'fonts' | 'modelPrices' | 'oldApp';
  credits: readonly string[];
  licences: readonly { name: string; url: string }[];
  websites: readonly string[];
}

const APACHE = { name: 'Apache-2.0', url: 'https://www.apache.org/licenses/LICENSE-2.0' };
const CC0 = { name: 'CC0 1.0', url: 'https://creativecommons.org/publicdomain/zero/1.0/' };

export const SOURCE_CREDITS: readonly SourceCredit[] = [
  {
    id: 'content',
    credits: ['Kenning course content'],
    licences: [{ name: 'MIT', url: 'https://opensource.org/license/mit' }],
    websites: ['https://github.com/AltanS/kenning-altan-fyi'],
  },
  {
    id: 'sentences',
    credits: ['Tatoeba'],
    licences: [{ name: 'CC BY 2.0 FR', url: 'https://creativecommons.org/licenses/by/2.0/fr/' }, CC0],
    websites: ['https://tatoeba.org/'],
  },
  {
    id: 'translator',
    credits: ['Mozilla, bergamot-translator 3.0 (v0.6.0)', 'Mozilla, Firefox translation models'],
    licences: [{ name: 'MPL-2.0', url: 'https://www.mozilla.org/en-US/MPL/2.0/' }],
    websites: ['https://github.com/mozilla/translations'],
  },
  {
    // Read 2026-12-27 in the model card of each repository, at the revision that scripts/packs/pins.json names. Google's
    // own page for Gemma 4 has the same licence: https://ai.google.dev/gemma/docs/gemma_4_license
    id: 'deviceModel',
    credits: [
      'Google, Gemma 4 E4B, build for graphics chips by the LiteRT community',
      'Google, Gemma 4 E4B, web build by the LiteRT community',
      'Google, Gemma 4 12B, build for graphics chips by the LiteRT community',
      'Google, Gemma 4 E2B, build for graphics chips by the LiteRT community',
      'Google, Gemma 4 E4B, converted to GGUF by Unsloth',
    ],
    licences: [APACHE],
    websites: [
      'https://huggingface.co/litert-community/gemma-4-E4B-it-litert-lm',
      'https://huggingface.co/litert-community/gemma-4-12B-it-litert-lm',
      'https://huggingface.co/litert-community/gemma-4-E2B-it-litert-lm',
      'https://huggingface.co/unsloth/gemma-4-E4B-it-qat-GGUF',
    ],
  },
  {
    id: 'litert',
    credits: ['Google, LiteRT-LM 0.21.0'],
    licences: [APACHE],
    websites: ['https://github.com/google-ai-edge/LiteRT-LM'],
  },
  {
    // The MIT licence asks for the copyright lines.
    id: 'wllama',
    credits: [
      'wllama 4.1.0, Copyright (c) 2024 Xuan Son NGUYEN',
      'llama.cpp, Copyright (c) 2023-2026 The ggml authors',
    ],
    licences: [{ name: 'MIT', url: 'https://opensource.org/license/mit' }],
    websites: ['https://github.com/ngxson/wllama', 'https://github.com/ggml-org/llama.cpp'],
  },
  {
    id: 'fonts',
    credits: [
      'Inter, Copyright 2016 The Inter Project Authors',
      'Victor Mono, Copyright 2023 The Victor Mono Project Authors',
      'Bricolage Grotesque, Copyright 2022 The Bricolage Grotesque Project Authors',
    ],
    licences: [{ name: 'OFL-1.1', url: 'https://openfontlicense.org/open-font-license-official-text/' }],
    websites: [
      'https://github.com/rsms/inter',
      'https://github.com/rubjo/victor-mono-font',
      'https://github.com/ateliertriay/bricolage',
    ],
  },
  {
    id: 'modelPrices',
    credits: ['models.dev, Copyright (c) 2025 models.dev'],
    licences: [{ name: 'MIT', url: 'https://github.com/sst/models.dev/blob/dev/LICENSE' }],
    websites: ['https://models.dev/'],
  },
  {
    id: 'oldApp',
    credits: ['Wikidata Lexemes', 'WikDict, Wiktionary'],
    licences: [CC0, { name: 'CC BY-SA 4.0', url: 'https://creativecommons.org/licenses/by-sa/4.0/' }],
    websites: ['https://www.wikidata.org/wiki/Wikidata:Lexicographical_data', 'https://www.wikdict.com/'],
  },
];
