import { describe, expect, it } from 'vitest';
import {
  actionTargetId,
  answerCopyText,
  modelConfirmationText,
  parseIntakeMessage,
  photoReadView,
  photoThumbnailUri,
  recapCounts,
} from '@/lib/diagnosis-chat-actions';
import { buildReport, reportCommentError, reportPath } from '@/lib/diagnosis-report';
import type { DiagnosisMessage } from '@/types/home';

const msg = (id: string, role: 'USER' | 'ASSISTANT', extra: Partial<DiagnosisMessage> = {}): DiagnosisMessage => ({
  id,
  sessionId: 's',
  role,
  content: 'x',
  createdAt: '2026-12-18T10:00:00.000Z',
  ...extra,
});

describe('actionTargetId', () => {
  it('is the last message only when it is an answer from Fix-It', () => {
    expect(actionTargetId([msg('1', 'USER'), msg('2', 'ASSISTANT')])).toBe('2');
  });
  it('disappears as soon as the user continues', () => {
    expect(actionTargetId([msg('1', 'USER'), msg('2', 'ASSISTANT'), msg('3', 'USER')])).toBeNull();
    expect(actionTargetId([])).toBeNull();
  });
});

describe('parseIntakeMessage', () => {
  it('splits brand, model, error code and symptom', () => {
    expect(parseIntakeMessage('Samsung, model WW90T534DAV\nError code: 4C\nThe drum will not spin.\nIt clicks.')).toEqual({
      kicker: 'Samsung · WW90T534DAV · Error 4C',
      body: 'The drum will not spin.\nIt clicks.',
    });
  });
  it('handles a brand-only intake and leaves other text whole', () => {
    expect(parseIntakeMessage('LG\nNot cooling.')).toEqual({ kicker: 'LG', body: 'Not cooling.' });
    expect(parseIntakeMessage('One line only')).toBeNull();
  });
});

describe('photo messages', () => {
  it('builds a data URI only for a JPEG thumbnail', () => {
    expect(photoThumbnailUri(msg('1', 'USER', { photo: { mimeType: 'image/jpeg', thumbnailBase64: 'AAA' } }))).toBe(
      'data:image/jpeg;base64,AAA',
    );
    expect(photoThumbnailUri(msg('1', 'USER'))).toBeNull();
  });
  it('reads the best model reading and flags an uncertain one', () => {
    const read = msg('2', 'ASSISTANT', {
      metadata: {
        photoRead: {
          brand: { value: 'Samsung', status: 'DETECTED', candidates: ['Samsung'] },
          modelNumber: { value: null, status: 'UNCERTAIN', candidates: ['WW90T534DAV', 'WW90T534DAW'] },
          message: null,
        },
      },
    });
    expect(photoReadView(read)).toEqual({ brand: 'Samsung', model: 'WW90T534DAV', modelUnsure: true });
  });
  it('shows nothing read for NOT_FOUND and for messages without a reading', () => {
    const none = msg('2', 'ASSISTANT', {
      metadata: {
        photoRead: {
          brand: { value: null, status: 'NOT_FOUND', candidates: [] },
          modelNumber: { value: null, status: 'NOT_FOUND', candidates: [] },
          message: null,
        },
      },
    });
    expect(photoReadView(none)).toEqual({ brand: null, model: null, modelUnsure: false });
    expect(photoReadView(msg('3', 'ASSISTANT'))).toBeNull();
    expect(photoReadView(msg('4', 'USER'))).toBeNull();
  });
  it('confirms a model as an ordinary sentence', () => {
    expect(modelConfirmationText('WW90T534DAV')).toBe('The model number is WW90T534DAV.');
  });
});

describe('recapCounts', () => {
  it('counts messages, safe checks and photos', () => {
    const list = [
      msg('1', 'USER', { photo: { mimeType: 'image/jpeg', thumbnailBase64: 'A' } }),
      msg('2', 'ASSISTANT', { metadata: { troubleshooting: { steps: ['a', 'b', 'c'] } } }),
      msg('3', 'USER'),
    ];
    expect(recapCounts(list)).toEqual({ messages: 3, checks: 3, photos: 1 });
  });
});

describe('report contract', () => {
  it('sends preset reasons without text', () => {
    expect(buildReport('UNSAFE_ADVICE', 'typed then switched')).toEqual({ reason: 'UNSAFE_ADVICE' });
    expect(buildReport('WRONG_FOR_APPLIANCE', '')).toEqual({ reason: 'WRONG_FOR_APPLIANCE' });
    expect(buildReport('NOT_HELPFUL', 'x')).toEqual({ reason: 'NOT_HELPFUL' });
  });
  it('stores Other with its optional comment', () => {
    expect(buildReport('OTHER', '  It told me to open the back panel.  ')).toEqual({
      reason: 'OTHER',
      comment: 'It told me to open the back panel.',
    });
    // The explanation is optional: an empty one still submits.
    expect(buildReport('OTHER', '   ')).toEqual({ reason: 'OTHER' });
  });
  it('limits the explanation and builds the path from ids', () => {
    expect(reportCommentError('a'.repeat(501))).not.toBeNull();
    expect(reportCommentError('')).toBeNull();
    expect(reportPath('s 1', 'm/2')).toBe('/diagnosis/s%201/messages/m%2F2/report');
  });
});

describe('answerCopyText', () => {
  it('copies the reply with its numbered safe checks', () => {
    const a = msg('2', 'ASSISTANT', { content: 'Check the tap.', metadata: { troubleshooting: { steps: ['Open it', 'Look at the hose'] } } });
    expect(answerCopyText(a)).toBe('Check the tap.\n\nThings you can safely check:\n1. Open it\n2. Look at the hose');
    expect(answerCopyText(msg('3', 'ASSISTANT', { content: 'Hi' }))).toBe('Hi');
  });
});
