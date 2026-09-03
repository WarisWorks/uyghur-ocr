import { describe, it, expect } from 'vitest';
import { PROVIDERS, selectProvider, describeAvailability } from '../_lib/providers/index.js';
import {
  buildSystemPrompt,
  buildUserPrompt,
  UEY_ALPHABET,
  UEY_VOWELS,
  UEY_CONSONANTS,
  UEY_HAMZA,
} from '../_lib/prompt.js';

describe('provider registry', () => {
  it('gives every provider the required contract', () => {
    for (const provider of PROVIDERS) {
      expect(typeof provider.id).toBe('string');
      expect(typeof provider.label).toBe('string');
      expect(typeof provider.envKey).toBe('string');
      expect(typeof provider.defaultModel).toBe('string');
      expect(typeof provider.isConfigured).toBe('function');
      expect(typeof provider.transcribe).toBe('function');
    }
  });

  it('uses unique ids', () => {
    const ids = PROVIDERS.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('covers the providers the roadmap called for', () => {
    expect(PROVIDERS.map((p) => p.id).sort()).toEqual(['anthropic', 'google', 'openai']);
  });
});

describe('selectProvider', () => {
  it('returns null when nothing is configured', () => {
    expect(selectProvider({})).toBeNull();
  });

  it('picks the only configured provider', () => {
    expect(selectProvider({ OPENAI_API_KEY: 'k' }).id).toBe('openai');
    expect(selectProvider({ GOOGLE_API_KEY: 'k' }).id).toBe('google');
  });

  it('prefers registration order when several are configured', () => {
    expect(selectProvider({ ANTHROPIC_API_KEY: 'k', OPENAI_API_KEY: 'k' }).id).toBe('anthropic');
  });

  it('honours an explicit provider choice', () => {
    const env = { ANTHROPIC_API_KEY: 'k', OPENAI_API_KEY: 'k', OCR_FALLBACK_PROVIDER: 'openai' };
    expect(selectProvider(env).id).toBe('openai');
  });

  it('fails closed when the named provider has no key', () => {
    // A deployment that names a provider it cannot use is misconfigured;
    // silently falling back to a different one would send traffic somewhere
    // the operator did not intend.
    const env = { ANTHROPIC_API_KEY: 'k', OCR_FALLBACK_PROVIDER: 'openai' };
    expect(selectProvider(env)).toBeNull();
  });

  it('fails closed on an unknown provider name', () => {
    expect(selectProvider({ ANTHROPIC_API_KEY: 'k', OCR_FALLBACK_PROVIDER: 'nope' })).toBeNull();
  });
});

describe('describeAvailability', () => {
  it('reports unavailable with no provider details when unconfigured', () => {
    expect(describeAvailability({})).toEqual({ available: false, provider: null, label: null, model: null });
  });

  it('reports the provider and model in use', () => {
    const info = describeAvailability({ ANTHROPIC_API_KEY: 'k' });
    expect(info).toMatchObject({ available: true, provider: 'anthropic', label: 'Claude' });
    expect(info.model).toBe('claude-opus-5');
  });

  it('reflects a model override', () => {
    const info = describeAvailability({ ANTHROPIC_API_KEY: 'k', ANTHROPIC_OCR_MODEL: 'claude-sonnet-5' });
    expect(info.model).toBe('claude-sonnet-5');
  });

  it('never discloses the API key', () => {
    const serialized = JSON.stringify(describeAvailability({ ANTHROPIC_API_KEY: 'sk-ant-secret-value' }));
    expect(serialized).not.toContain('sk-ant-secret-value');
    expect(serialized).not.toContain('secret');
  });
});

describe('transcription prompt', () => {
  it('models the alphabet as 8 vowels plus 24 consonants', () => {
    // UEY has exactly 32 letters. The hamza carrier is a carrier for a
    // standalone vowel, not a 33rd letter, and conflating the two produces a
    // prompt that misdescribes the script to the model.
    expect(UEY_VOWELS).toHaveLength(8);
    expect(UEY_CONSONANTS).toHaveLength(24);
    expect(UEY_ALPHABET).toHaveLength(32);
    expect(UEY_ALPHABET.map(([ch]) => ch)).not.toContain(UEY_HAMZA[0]);
  });

  it('uses distinct code points for every letter', () => {
    const codePoints = UEY_ALPHABET.map(([, cp]) => cp);
    expect(new Set(codePoints).size).toBe(32);
  });

  it('names every letter of the Uyghur alphabet with its code point', () => {
    const prompt = buildSystemPrompt('uig');
    for (const [char, codePoint] of UEY_ALPHABET) {
      expect(prompt).toContain(char);
      expect(prompt).toContain(codePoint);
    }
    expect(prompt).toContain(UEY_HAMZA[1]);
  });

  it('states the hamza rule for vowels after vowels, not only word-initially', () => {
    const prompt = buildSystemPrompt('uig');
    expect(prompt).toMatch(/follows another vowel/i);
  });

  it('warns against the Arabic and Persian look-alikes', () => {
    const prompt = buildSystemPrompt('uig');
    // These substitutions are the dominant failure mode for vision models on
    // Uyghur, so the prompt must call each one out explicitly.
    expect(prompt).toContain('U+06BE');
    expect(prompt).toContain('U+0647');
    expect(prompt).toContain('U+0643');
    expect(prompt).toContain('U+06A9');
    expect(prompt).toContain('U+0649');
    expect(prompt).toContain('U+06CC');
  });

  it('describes the hamza carrier for vowel-initial words', () => {
    expect(buildSystemPrompt('uig')).toContain('ئ');
    expect(buildSystemPrompt('uig')).toMatch(/hamza/i);
  });

  it('forbids translation and commentary', () => {
    // Whitespace-tolerant: the prompt is hard-wrapped for readability.
    const prompt = buildSystemPrompt('uig');
    expect(prompt).toMatch(/no\s+translation/i);
    expect(prompt).toMatch(/no\s+commentary/i);
  });

  it('instructs the model not to correct the source', () => {
    expect(buildSystemPrompt('uig')).toMatch(/transcribing, not correcting/i);
  });

  it('switches guidance by language', () => {
    expect(buildSystemPrompt('tur')).toMatch(/Turkish/);
    expect(buildSystemPrompt('ara')).toMatch(/Arabic/);
    // An unknown code should not produce a promptless request.
    expect(buildSystemPrompt('zzz')).toMatch(/Uyghur/);
  });

  it('includes the user hint when given', () => {
    expect(buildUserPrompt('a handwritten letter')).toContain('a handwritten letter');
    expect(buildUserPrompt()).not.toMatch(/Additional context/);
  });
});
