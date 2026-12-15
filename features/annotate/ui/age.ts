// Age colour: rank the annotation's distinct commits by time, newest first; rank r of n gets bucket floor(5r / n), 0 newest.
import type { BlameCommit } from '../server.ts';

export function ageBuckets({ commits }: { commits: Record<string, Pick<BlameCommit, 'time'>> }) {
  const hashes = Object.keys(commits).sort((a, b) => commits[b].time - commits[a].time);
  return Object.fromEntries(hashes.map((h, r) => [h, Math.floor((5 * r) / hashes.length)]));
}
