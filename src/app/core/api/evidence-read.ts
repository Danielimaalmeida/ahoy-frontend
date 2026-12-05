import type { EvidenceRead } from '@domain/browser-runs';
import { techLine } from '@core/commands/command-error';
import { isNotFound, type ApiResult } from './api-error';

/** What reading a screenshot's or a recording's bytes gave, for the evidence gallery: one Ahoy no longer keeps is gone. */
export function evidenceRead(result: ApiResult<Blob>): EvidenceRead {
  if (result.ok) return { kind: 'ready', bytes: result.value };
  return isNotFound(result.error)
    ? { kind: 'gone' }
    : { kind: 'failed', tech: techLine(result.error) };
}
