import { useEffect, useState } from 'react';

import { useCast } from '../characters/castStore.js';
import { characterLabel } from '../characters/profiles.js';
import { getActivityText } from '../office/components/activityText.js';
import type { OfficeState } from '../office/engine/officeState.js';
import type { ToolActivity } from '../office/types.js';
import { transport } from '../transport/index.js';
import type { TabStatus } from './AgentCard.js';
import { CharacterMugShot } from './CharacterMugShot.js';
import { STATUS_DOT } from './statusDot.js';
import { Button } from './ui/Button.js';
import { PixelIcon } from './ui/PixelIcon.js';

/** How often the panel re-reads the office (the characters live outside React). */
const REFRESH_MS = 300;
const OPEN_KEY = 'pixel-agents.teamPanel.open';

/** What each dot colour means, in the order an agent goes through them. */
const KEY: { status: TabStatus; label: string }[] = [
  { status: 'working', label: 'Working' },
  { status: 'attention', label: 'Needs your OK' },
  { status: 'idle', label: 'Done, your turn' },
  { status: 'disconnected', label: 'Lost connection' },
];

interface TeamPanelProps {
  officeState: OfficeState;
  agents: number[];
  agentTools: Record<number, ToolActivity[]>;
  statusFor: (agentId: number) => TabStatus | null;
  selectedAgentId: number | null;
  onSelect: (agentId: number) => void;
  /** A read-only office can look but not change anyone's character. */
  readOnly?: boolean;
}

/** "Using mcp__Claude_Browser__computer" reads as "Using computer (Claude Browser)". */
function tidyTool(text: string): string {
  return text.replace(
    /mcp__(.+?)__(\S+)/,
    (_, server: string, tool: string) =>
      `${tool.replace(/_/g, ' ')} (${server.replace(/_/g, ' ')})`,
  );
}

/** One line on what an agent is up to, in words. */
function describe(
  status: TabStatus | null,
  activity: string,
  awaitingInput: boolean,
): { headline: string; detail: string | null } {
  if (status === 'disconnected') return { headline: 'Lost connection', detail: null };
  if (status === 'attention') return { headline: 'Needs your OK', detail: activity };
  if (status === 'idle')
    return { headline: awaitingInput ? 'Waiting for your reply' : 'Done, your turn', detail: null };
  if (status === 'working')
    return { headline: 'Working', detail: activity === 'Idle' ? 'Thinking…' : activity };
  return { headline: 'Quiet, no activity yet', detail: null };
}

/**
 * Everyone in the office at a glance: who they are, which folder they work in,
 * and what they're doing right now, without hovering. A key explains the dot
 * colours (the same ones the agent cards and the office labels use). Each row
 * can dress its agent as another character from the roster.
 */
export function TeamPanel({
  officeState,
  agents,
  agentTools,
  statusFor,
  selectedAgentId,
  onSelect,
  readOnly = false,
}: TeamPanelProps) {
  const [open, setOpen] = useState(() => localStorage.getItem(OPEN_KEY) !== 'closed');
  const [picking, setPicking] = useState<number | null>(null);
  const [, setTick] = useState(0);
  const { profiles } = useCast();

  useEffect(() => {
    const timer = setInterval(() => setTick((n) => n + 1), REFRESH_MS);
    return () => clearInterval(timer);
  }, []);

  const toggle = () => {
    setOpen((v) => {
      localStorage.setItem(OPEN_KEY, v ? 'closed' : 'open');
      return !v;
    });
  };

  const rows = agents.flatMap((id) => {
    const ch = officeState.characters.get(id);
    if (!ch) return [];
    const helpers = [...officeState.characters.values()].filter(
      (c) => c.isSubagent && c.parentAgentId === id,
    ).length;
    const status = statusFor(id);
    const activity = tidyTool(
      getActivityText(id, agentTools, ch.isActive, ch.bubbleType, ch.waitingAwaitingInput ?? false),
    );
    return [{ id, ch, helpers, status, ...describe(status, activity, !!ch.waitingAwaitingInput) }];
  });

  return (
    <div
      className="team-panel pointer-events-auto pixel-panel flex flex-col w-[300px] max-h-[70vh]"
      data-testid="team-panel"
    >
      <button
        type="button"
        className="flex items-center justify-between gap-8 px-10 py-6 text-left cursor-pointer"
        onClick={toggle}
        aria-expanded={open}
      >
        <span className="text-sm leading-none">
          Team <span className="text-text-muted">({rows.length})</span>
        </span>
        <PixelIcon name={open ? 'down' : 'next'} />
      </button>

      {open && (
        <>
          <div className="flex flex-col overflow-y-auto">
            {rows.length === 0 && (
              <p className="px-10 pb-8 text-2xs text-text-muted leading-tight">
                No agents yet. Start one with + at the bottom.
              </p>
            )}
            {rows.map(({ id, ch, helpers, status, headline, detail }) => (
              <div key={id} className="flex flex-col">
                <div
                  className={`team-row group flex items-center gap-8 px-8 py-4 cursor-pointer ${
                    selectedAgentId === id ? 'team-row-selected' : ''
                  }`}
                  onClick={() => onSelect(id)}
                  title="Show this agent"
                >
                  <CharacterMugShot palette={ch.palette} repeat={ch.repeat} zoom={2} />
                  <div className="flex flex-col min-w-0 flex-1 gap-2">
                    <span className="text-2xs leading-none truncate text-text-muted">
                      {ch.directoryName || characterLabel(profiles[ch.palette], ch.palette)}
                      {helpers > 0 && ` · ${helpers} helper${helpers > 1 ? 's' : ''}`}
                    </span>
                    <span className="flex items-center gap-4 text-xs leading-none">
                      <span
                        className={`flex shrink-0 ${status ? STATUS_DOT[status] : 'text-text-muted'}`}
                      >
                        <PixelIcon name="dot" scale={1} />
                      </span>
                      <span className="truncate">{headline}</span>
                    </span>
                    {detail && (
                      <span className="text-2xs leading-none truncate text-text-muted">
                        {detail}
                      </span>
                    )}
                  </div>
                  {!readOnly && (
                    <Button
                      variant="ghost"
                      size="icon"
                      title="Change character"
                      aria-label="Change character"
                      className="shrink-0 opacity-60 group-hover:opacity-100"
                      onClick={(e) => {
                        e.stopPropagation();
                        setPicking((p) => (p === id ? null : id));
                      }}
                    >
                      <PixelIcon name="characters" />
                    </Button>
                  )}
                </div>
                {picking === id && (
                  <div
                    className="flex flex-wrap gap-4 px-8 pb-8"
                    data-testid="team-character-picker"
                  >
                    {profiles.map((profile, index) => (
                      <button
                        key={profile.id ?? index}
                        type="button"
                        title={characterLabel(profile, index)}
                        className={`team-pick cursor-pointer ${index === ch.palette ? 'team-pick-current' : ''}`}
                        onClick={() => {
                          transport.send({ type: 'setAgentCharacter', id, palette: index });
                          setPicking(null);
                        }}
                      >
                        <CharacterMugShot palette={index} repeat={0} zoom={2} />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>

          <div className="flex flex-wrap gap-x-10 gap-y-4 px-10 py-6 border-t-2 border-border">
            {KEY.map(({ status, label }) => (
              <span
                key={status}
                className="flex items-center gap-3 text-2xs leading-none text-text-muted"
              >
                <span className={`flex ${STATUS_DOT[status]}`}>
                  <PixelIcon name="dot" scale={1} />
                </span>
                {label}
              </span>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
