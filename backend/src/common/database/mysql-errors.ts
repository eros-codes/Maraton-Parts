import { QueryFailedError } from 'typeorm';

export function isDuplicateEntryError(error: unknown): boolean {
  if (!(error instanceof QueryFailedError)) {
    return false;
  }
  const driverError = error.driverError as
    { code?: string; errno?: number } | undefined;
  return driverError?.code === 'ER_DUP_ENTRY' || driverError?.errno === 1062;
}

// ER_BAD_NULL_ERROR, ER_WARN_DATA_OUT_OF_RANGE, ER_TRUNCATED_WRONG_VALUE,
// ER_TRUNCATED_WRONG_VALUE_FOR_FIELD, ER_DATA_TOO_LONG
const UNSTORABLE_VALUE = [1048, 1264, 1292, 1366, 1406];

export function isUnstorableValueError(error: unknown): boolean {
  if (!(error instanceof QueryFailedError)) return false;
  const { errno } = (error.driverError ?? {}) as { errno?: number };
  return errno !== undefined && UNSTORABLE_VALUE.includes(errno);
}
