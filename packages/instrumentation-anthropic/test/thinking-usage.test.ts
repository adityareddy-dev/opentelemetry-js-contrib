/*
 * Copyright The OpenTelemetry Authors
 * SPDX-License-Identifier: Apache-2.0
 */

import './load-instrumentation';
import {
  getTestSpans,
  resetMemoryExporter,
} from '@opentelemetry/contrib-test-utils';
import { TelemetryHandler } from '@opentelemetry/genai-util';
import { expect } from 'expect';
import { ResponseRecorder } from '../src/utils';

describe('Anthropic thinking tokens', () => {
  const handler = new TelemetryHandler({
    instrumentationName: 'test',
    instrumentationVersion: '0.0.0',
  });

  beforeEach(() => resetMemoryExporter());

  it('records a breakdown passed directly to the shared handler', () => {
    const invocation = handler.startInference({ providerName: 'anthropic' });
    invocation.setUsage({
      inputTokenCount: 25,
      outputTokenCount: 6,
      reasoningTokenCount: 2,
    });
    invocation.stop();

    expect(getTestSpans()[0].attributes).toMatchObject({
      'gen_ai.usage.output_tokens': 6,
      'gen_ai.usage.reasoning.output_tokens': 2,
    });
  });

  it('includes thinking tokens in the output total only once', () => {
    const invocation = handler.startInference({ providerName: 'anthropic' });
    new ResponseRecorder(invocation).recordMessage({
      usage: {
        input_tokens: 25,
        output_tokens: 12,
        output_tokens_details: { thinking_tokens: 4 },
      },
    });
    invocation.stop();

    expect(getTestSpans()[0].attributes).toMatchObject({
      'gen_ai.usage.output_tokens': 12,
      'gen_ai.usage.reasoning.output_tokens': 4,
    });
  });

  for (const deltas of [[6], [4, 6]]) {
    it(`uses the last cumulative count for output totals ${deltas.join(', ')}`, () => {
      const invocation = handler.startInference({ providerName: 'anthropic' });
      const recorder = new ResponseRecorder(invocation);
      recorder.recordStreamEvent({
        type: 'message_start',
        message: { usage: { input_tokens: 25, output_tokens: 0 } },
      });
      for (const total of deltas) {
        recorder.recordStreamEvent({
          type: 'message_delta',
          usage: {
            output_tokens: total,
            output_tokens_details: { thinking_tokens: total === 6 ? 2 : 1 },
          },
        });
      }
      invocation.stop();

      expect(getTestSpans()[0].attributes).toMatchObject({
        'gen_ai.usage.input_tokens': 25,
        'gen_ai.usage.output_tokens': 6,
        'gen_ai.usage.reasoning.output_tokens': 2,
      });
    });
  }
});
