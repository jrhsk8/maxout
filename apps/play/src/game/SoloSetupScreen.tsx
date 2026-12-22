/** Solo before you start: level and game type. */

import { useMemo } from 'react';

import type { LevelPb } from '@trainer/data';

import { soloCopy } from '../copy/solo.js';
import { OptionPills } from '../duel/index.js';
import { CountUp } from '../motion/motion.js';
import { fmt } from '../tables/format.js';
import {
  GAME_TYPE_HINT,
  GAME_TYPE_ORDER,
  GAME_TYPE_PICKERS,
  GAME_TYPE_TITLE,
  type GameTypeKind,
  type ModifierState,
  type PickerField,
  type SetModifierFn,
} from './solo-game-type.js';
import { loadPbs, type SoloPb } from './solo-pbs.js';

const START_LEVELS = Array.from({ length: 30 }, (_, i) => i);

// The levels people really start on, plus 29 to practice the killscreen.
const COMMON_START_LEVELS = [0, 6, 9, 12, 15, 18, 19, 29];

// PAL has no start above 19 and doesn't get faster after it.
const PAL_START_LEVELS = Array.from({ length: 20 }, (_, i) => i);
const PAL_COMMON_START_LEVELS = [0, 6, 9, 12, 15, 18, 19];

// The number can be a fraction while it's counting up.
const rollFmt = (n: number) => fmt(Math.round(n));

function ModifierPicker({
  fields,
  explainer,
  disabled,
}: {
  fields: PickerField[];
  explainer: string;
  disabled: boolean;
}) {
  return (
    <>
      {fields.map((field) => (
        <select
          key={field.testId}
          data-testid={field.testId}
          className="duel-select"
          aria-label={field.ariaLabel}
          disabled={disabled}
          value={field.value}
          onChange={(e) => field.onChange(e.target.value)}
        >
          {field.options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      ))}
      <div className="option-pills-hint" data-testid="solo-modifier-explainer">
        {explainer}
      </div>
    </>
  );
}

export interface SoloSetupScreenProps {
  startLevel: number;
  setStartLevel: (level: number) => void;
  otherLevelOpen: boolean;
  setOtherLevelOpen: (open: boolean) => void;
  gameTypeKind: GameTypeKind;
  setGameTypeKind: (kind: GameTypeKind) => void;
  modifiers: ModifierState;
  setModifier: SetModifierFn;
  consoleMode: boolean;
  setConsoleMode: (mode: boolean) => void;
  consolePal: boolean;
  setConsolePal: (pal: boolean) => void;
  onOpenConsole?: () => void;
  consoleReady: boolean;
  isAnonymous: boolean;
  best: number | null;
  /** The signed-in account's server-side per-level PBs, keyed by start level. */
  serverLevelPbs: Record<number, LevelPb> | null;
  onPlay: () => void;
}

/** Solo's pregame setup screen: play-on, start level, and the game-type picker. */
export function SoloSetupScreen({
  startLevel,
  setStartLevel,
  otherLevelOpen,
  setOtherLevelOpen,
  gameTypeKind,
  setGameTypeKind,
  modifiers,
  setModifier,
  consoleMode,
  setConsoleMode,
  consolePal,
  setConsolePal,
  onOpenConsole,
  consoleReady,
  isAnonymous,
  best,
  serverLevelPbs,
  onPlay,
}: SoloSetupScreenProps) {
  // PAL keeps its own.
  const isPalKind = gameTypeKind === 'pal';
  const consoleSelected = consoleMode && consoleReady;
  const palPicked = consoleSelected ? consolePal : isPalKind;
  const localPbs: Record<number, SoloPb> = useMemo(() => {
    const storage =
      typeof localStorage === 'undefined'
        ? { getItem: () => null, setItem: () => {} }
        : localStorage;
    return loadPbs(storage, palPicked ? 'pal' : 'ntsc');
  }, [palPicked]);
  // Use the account's best once it loads, and this browser's until then.
  const levelPb: SoloPb | LevelPb | undefined =
    serverLevelPbs?.[startLevel] ?? localPbs[startLevel];
  const commonLevels = isPalKind ? PAL_COMMON_START_LEVELS : COMMON_START_LEVELS;
  const otherLevels = isPalKind ? PAL_START_LEVELS : START_LEVELS;
  const otherLevel = otherLevelOpen || !commonLevels.includes(startLevel);
  const picker = GAME_TYPE_PICKERS[gameTypeKind];

  return (
    <>
      <div className="screen-heading">
        <div className="screen-kicker">{soloCopy.soloKicker}</div>
        <h1 className="screen-title">{soloCopy.freePlayTitle}</h1>
      </div>
      {/* Hidden for someone new, so there isn't an empty box. */}
      {best !== null || levelPb ? (
        <div className="statbox-row history-strip">
          {best !== null ? (
            <div className="statbox" data-testid="solo-best">
              <div className="statbox-label">{soloCopy.statPersonalBest}</div>
              <div className="statbox-value">
                <CountUp value={best} format={rollFmt} />
              </div>
            </div>
          ) : null}
          {levelPb ? (
            <div className="statbox" data-testid="solo-pb">
              <div className="statbox-label">{soloCopy.statLevelBest(startLevel)}</div>
              <div className="statbox-value">
                <CountUp value={levelPb.score} format={rollFmt} />
              </div>
            </div>
          ) : null}
          {levelPb ? (
            <div className="statbox">
              <div className="statbox-label">{soloCopy.statLevelBestLines}</div>
              <div className="statbox-value">
                <CountUp value={levelPb.lines} format={rollFmt} />
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
      <div className="solo-setup-col">
        {/* Guests can't use a console, so don't show it. */}
        {isAnonymous ? null : (
          <div data-testid="solo-play-on" role="radiogroup" aria-label={soloCopy.playOnLabel}>
            <div className="field-label">{soloCopy.playOnLabel}</div>
            <OptionPills
              options={[
                { id: 'clone', title: soloCopy.inBrowserTitle, desc: soloCopy.inBrowserHint },
                {
                  id: 'console',
                  title: soloCopy.fromConsoleTitle,
                  desc: consoleReady ? soloCopy.fromConsoleReadyHint : soloCopy.fromConsoleHint,
                },
              ]}
              selectedId={consoleMode ? 'console' : 'clone'}
              // Only leave the page if the console isn't set up yet.
              onSelect={(id) =>
                id === 'console'
                  ? consoleReady
                    ? setConsoleMode(true)
                    : onOpenConsole?.()
                  : setConsoleMode(false)
              }
            />
          </div>
        )}
        {consoleSelected ? (
          <div
            data-testid="solo-console-game"
            role="radiogroup"
            aria-label={soloCopy.consoleGameLabel}
          >
            <div className="field-label">{soloCopy.consoleGameLabel}</div>
            <OptionPills
              options={[
                { id: 'ntsc', title: soloCopy.consoleNtscTitle, desc: soloCopy.consoleNtscHint },
                { id: 'pal', title: soloCopy.consolePalTitle, desc: soloCopy.consolePalHint },
              ]}
              selectedId={consolePal ? 'pal' : 'ntsc'}
              onSelect={(id) => setConsolePal(id === 'pal')}
            />
            {consolePal ? <div className="option-pills-hint">{soloCopy.consolePalNote}</div> : null}
          </div>
        ) : null}
        <div className={consoleSelected ? 'solo-level-group is-dimmed' : 'solo-level-group'}>
          <div className="field-label">{soloCopy.startLevelLabel}</div>
          <div className="level-pills" role="radiogroup" aria-label={soloCopy.startLevelLabel}>
            {commonLevels.map((level) => (
              <button
                key={level}
                type="button"
                role="radio"
                className="level-pill"
                aria-checked={!otherLevel && startLevel === level}
                disabled={consoleSelected}
                onClick={() => {
                  setOtherLevelOpen(false);
                  setStartLevel(level);
                }}
              >
                {level}
              </button>
            ))}
            <button
              type="button"
              role="radio"
              className="level-pill"
              aria-checked={otherLevel}
              disabled={consoleSelected}
              onClick={() => setOtherLevelOpen(true)}
            >
              {soloCopy.otherLevelButton}
            </button>
          </div>
          {otherLevel ? (
            <select
              data-testid="solo-level"
              className="duel-select solo-level-select"
              aria-label={soloCopy.startLevelLabel}
              disabled={consoleSelected}
              value={startLevel}
              onChange={(e) => setStartLevel(Number(e.target.value))}
            >
              {otherLevels.map((level) => (
                <option key={level} value={level}>
                  {level}
                </option>
              ))}
            </select>
          ) : null}
          {consoleSelected ? (
            <div className="option-pills-hint">{soloCopy.levelFromConsoleHint}</div>
          ) : null}
        </div>
        <div className={consoleSelected ? 'solo-level-group is-dimmed' : 'solo-level-group'}>
          <div className="field-label">{soloCopy.gameTypeLabel}</div>
          <select
            data-testid="solo-game-type"
            className="duel-select"
            aria-label={soloCopy.gameTypeLabel}
            disabled={consoleSelected}
            value={gameTypeKind}
            onChange={(e) => setGameTypeKind(e.target.value as GameTypeKind)}
          >
            {GAME_TYPE_ORDER.map((kind) => (
              <option key={kind} value={kind}>
                {GAME_TYPE_TITLE[kind]}
              </option>
            ))}
          </select>
          <div className="option-pills-hint" data-testid="solo-mode-hint">
            {GAME_TYPE_HINT[gameTypeKind]}
          </div>
          {picker ? (
            <ModifierPicker
              fields={picker.fields(modifiers, setModifier)}
              explainer={picker.explainer(modifiers)}
              disabled={consoleSelected}
            />
          ) : null}
          {/* PAL is a full game, so don't call it training. */}
          {gameTypeKind !== 'standard' && !isPalKind && !consoleSelected ? (
            <div className="option-pills-hint">{soloCopy.typedGameNote}</div>
          ) : null}
        </div>
        <div className="duel-actions">
          <button
            type="button"
            className="cta-primary"
            disabled={consoleMode && !consoleReady}
            onClick={onPlay}
          >
            {soloCopy.playButton}
          </button>
        </div>
        {consoleMode && !consoleReady ? (
          <p className="note-warn" data-testid="solo-console-not-ready">
            {soloCopy.consoleFeedNotReadyHint}
          </p>
        ) : null}
      </div>
    </>
  );
}
