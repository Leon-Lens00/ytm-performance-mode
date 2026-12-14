export interface MutationSummary {
  addedRowIds: readonly string[];
  rootRemoved: boolean;
}

export interface ReducedMutations {
  rowIds: string[];
  rediscover: boolean;
}

export function reduceMutations(records: readonly MutationSummary[]): ReducedMutations {
  const seen = new Set<string>();
  let rediscover = false;

  for (const record of records) {
    rediscover ||= record.rootRemoved;
    for (const id of record.addedRowIds) seen.add(id);
  }

  return { rowIds: [...seen], rediscover };
}
