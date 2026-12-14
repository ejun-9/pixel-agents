import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createAgentState } from '../src/agentState.js';
import { AgentStateStore } from '../src/agentStateStore.js';
import { setAgentCharacter } from '../src/characterRemap.js';
import { conversationLook } from '../src/conversations.js';
import { FileStateAdapter } from '../src/fileStateAdapter.js';
import { assignPaletteIfNeeded } from '../src/paletteAssigner.js';

/** The Team panel's "Change character": an agent already in the office swaps look. */
describe('setAgentCharacter', () => {
  let tempHome: string;
  let originalHome: string | undefined;
  let store: AgentStateStore;

  const agent = (id: number, palette: number | undefined, extra: Record<string, unknown> = {}) => {
    const a = createAgentState({
      id,
      sessionId: `s${id}`,
      projectDir: tempHome,
      jsonlFile: path.join(tempHome, `s${id}.jsonl`),
      isExternal: true,
      palette,
      repeat: palette === undefined ? undefined : 0,
      ...extra,
    });
    store.set(id, a);
    return a;
  };

  beforeEach(() => {
    tempHome = fs.mkdtempSync(path.join(os.tmpdir(), 'pxl-swap-'));
    originalHome = process.env.HOME;
    process.env.HOME = tempHome;
    store = new AgentStateStore();
    store.setAdapter(new FileStateAdapter({ namespace: 'standalone' }));
  });

  afterEach(() => {
    process.env.HOME = originalHome;
    store.dispose();
    fs.rmSync(tempHome, { recursive: true, force: true });
  });

  it('dresses the agent and its followers, as the next repeat of a worn character', () => {
    agent(1, 0);
    agent(2, 3);
    agent(3, 0, { leadAgentId: 1 });
    const looks = setAgentCharacter(store, 1, 3, 6);
    expect(looks).toEqual([
      { id: 1, palette: 3, repeat: 1 },
      { id: 3, palette: 3, repeat: 1 },
    ]);
    expect(store.get(1)?.palette).toBe(3);
  });

  it('refuses an unknown agent, an out-of-range character, or no change', () => {
    agent(1, 2);
    expect(setAgentCharacter(store, 9, 1, 6)).toEqual([]);
    expect(setAgentCharacter(store, 1, 6, 6)).toEqual([]);
    expect(setAgentCharacter(store, 1, -1, 6)).toEqual([]);
    expect(setAgentCharacter(store, 1, 2, 6)).toEqual([]);
  });

  it('is remembered for the session, so a re-adopted agent comes back in it', () => {
    agent(1, 0);
    setAgentCharacter(store, 1, 4, 6);
    expect(conversationLook('s1')?.palette).toBe(4);
    store.delete(1);
    const back = agent(7, undefined, { sessionId: 's1' });
    assignPaletteIfNeeded(back, store);
    expect(back.palette).toBe(4);
  });
});
