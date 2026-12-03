import { describe, expect, it, vi } from 'vitest';
import { MAX_CHAT_MESSAGE_LENGTH } from '@/lib/diagnosis-chat';
import { cleanTranscript, createDictationCollector, dictationError, mergeTranscript } from '@/lib/voice-dictation';

describe('cleanTranscript', () => {
  it('collapses whitespace and trims', () => {
    expect(cleanTranscript('  it   makes\n a  noise ')).toBe('it makes a noise');
    expect(cleanTranscript('   ')).toBe('');
  });
});

describe('mergeTranscript', () => {
  it('uses the transcript alone for an empty or blank draft', () => {
    expect(mergeTranscript('', ' water  stays ').text).toBe('water stays');
    expect(mergeTranscript('  \n ', 'water stays').text).toBe('water stays');
  });

  it('appends to an existing draft with exactly one space', () => {
    expect(mergeTranscript('It hums.', 'Then clicks').text).toBe('It hums. Then clicks');
    expect(mergeTranscript('It hums.   ', '  Then clicks ').text).toBe('It hums. Then clicks');
  });

  it('keeps the line breaks the user typed', () => {
    expect(mergeTranscript('Line one\nLine two\n', 'line three').text).toBe('Line one\nLine two\nline three');
    expect(mergeTranscript('Line one\n  ', 'next').text).toBe('Line one\nnext');
  });

  it('leaves the draft untouched when nothing was recognized', () => {
    expect(mergeTranscript('keep me ', '   ').text).toBe('keep me ');
  });

  it('reports over-limit text without dropping a character', () => {
    const draft = 'a'.repeat(MAX_CHAT_MESSAGE_LENGTH - 2);
    const merged = mergeTranscript(draft, 'bcdef');
    expect(merged.text).toBe(`${draft} bcdef`);
    expect(merged.overLimit).toBe(true);
    expect(merged.excess).toBe(4);
  });

  it('allows exactly the limit, ignoring surrounding whitespace', () => {
    const exact = 'a'.repeat(MAX_CHAT_MESSAGE_LENGTH);
    expect(mergeTranscript(`${exact}  `, '')).toMatchObject({ overLimit: false, excess: 0 });
    expect(mergeTranscript('', exact).overLimit).toBe(false);
  });
});

describe('createDictationCollector', () => {
  it('shows partials and delivers the first final result only once', () => {
    const deliver = vi.fn();
    const collector = createDictationCollector(deliver);
    expect(collector.result('it makes', false)).toBe('it makes');
    expect(collector.result('it makes a noise', true)).toBe('');
    expect(collector.result('it makes a noise', true)).toBe('');
    collector.finish();
    expect(deliver).toHaveBeenCalledTimes(1);
    expect(deliver).toHaveBeenCalledWith('it makes a noise');
  });

  it('delivers the latest partial when the engine ends without a final result', () => {
    const deliver = vi.fn();
    const collector = createDictationCollector(deliver);
    collector.result('the drum', false);
    collector.result('the drum stops', false);
    collector.finish();
    collector.finish();
    expect(deliver.mock.calls).toEqual([['the drum stops']]);
  });

  it('keeps the partial when the final result is empty', () => {
    const deliver = vi.fn();
    const collector = createDictationCollector(deliver);
    collector.result('it leaks', false);
    collector.result('', true);
    expect(deliver.mock.calls).toEqual([['it leaks']]);
  });

  it('delivers nothing when nothing was heard', () => {
    const deliver = vi.fn();
    const collector = createDictationCollector(deliver);
    collector.result('  ', false);
    expect(collector.hasHeard()).toBe(false);
    collector.finish();
    expect(deliver).not.toHaveBeenCalled();
  });
});

describe('dictationError', () => {
  it('offers Settings only for a denied permission', () => {
    expect(dictationError('not-allowed')).toMatchObject({ canOpenSettings: true });
    expect(dictationError('network')).toMatchObject({ canOpenSettings: false });
    expect(dictationError('service-not-allowed')).toMatchObject({ canOpenSettings: false });
  });

  it('stays silent for a deliberate abort', () => {
    expect(dictationError('aborted')).toBeNull();
  });

  it('gives a plain message for known and unknown codes', () => {
    expect(dictationError('no-speech')?.message).toMatch(/did not catch/);
    expect(dictationError('speech-timeout')?.message).toMatch(/did not catch/);
    expect(dictationError('something-new')?.message).toMatch(/keep typing/);
  });
});
