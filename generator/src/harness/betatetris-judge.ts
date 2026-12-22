/** Runs BetaTetris. */

import { spawn, spawnSync } from 'node:child_process';
import { join } from 'node:path';

import { type ConsensusJudge, runConsensusJudge } from '../pipeline/consensus.js';
import { REPO_ROOT } from './repo-env.js';

export function createBetaTetrisJudge(label = 'bt'): ConsensusJudge {
  const BT = join(REPO_ROOT, 'engines', 'betatetris');
  const CONSENSUS = join(BT, 'consensus.py');
  // On Linux it can be set up with a `bt-run` command that does all of this.
  const useBtRun = spawnSync('bt-run', ['true'], { stdio: 'ignore' }).error === undefined;
  const btEnv = {
    ...process.env,
    BT_HOME: BT + '\\',
    BT_REPO_PY: join(BT, 'betatetris-tablebase', 'python'),
    BT_MODELS: join(BT, 'models'),
    BT_OUT: BT + '\\',
  };
  return runConsensusJudge((inPath, outPath) => {
    return new Promise<void>((resolve, reject) => {
      const ch = useBtRun
        ? spawn('bt-run', ['python', CONSENSUS, inPath, outPath], {
            cwd: REPO_ROOT,
            stdio: ['ignore', 'inherit', 'inherit'],
          })
        : spawn('python', [CONSENSUS, inPath, outPath], {
            env: btEnv,
            stdio: ['ignore', 'inherit', 'inherit'],
          });
      ch.on('error', reject);
      ch.on('close', (c) => (c === 0 ? resolve() : reject(new Error(`consensus.py exited ${c}`))));
    });
  }, `bt-${label}`);
}
