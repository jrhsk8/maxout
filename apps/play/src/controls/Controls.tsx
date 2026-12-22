/** The Settings page. */

import { useEffect, useState } from 'react';

import {
  ACTIONS,
  findClashes,
  type KeyBindings,
  keyLabel,
  rebind,
  type RebindableAction,
} from '../board/index.js';
import { controlsCopy } from '../copy/controls.js';
import {
  GAME_TO_PLACEMENT,
  type PadBindings,
  padControlLabel,
  PLACEMENT_TO_GAME,
} from '../game/game-bindings.js';
import { connectedPads, detectNewPress, type PadSnapshot, snapshotPad } from '../game/gamepad.js';
import { usePrefs } from '../prefs/index.js';
import { useMediaQuery } from '../useMediaQuery.js';
import { ToggleRow } from './ToggleSwitch.js';
import { TouchLockPicker } from './TouchLockPicker.js';
import { useKeyCapture } from './useKeyCapture.js';

export interface ControlsProps {
  onChange: (bindings: KeyBindings) => void;
  onPadChange?: (pad: PadBindings) => void;
  onMutedChange: (muted: boolean) => void;
  onTetrisFlashChange: (enabled: boolean) => void;
  onHzDisplayChange: (enabled: boolean) => void;
}

const LABELS: Record<RebindableAction, string> = Object.fromEntries(
  ACTIONS.map(({ action, label }) => [action, label]),
) as Record<RebindableAction, string>;

function capClass(base: string, listening: boolean, clashing: boolean): string {
  if (listening) return `${base} keycap-listening`;
  return clashing ? `${base} keycap-clash` : base;
}

export function Controls({
  onChange,
  onPadChange,
  onMutedChange,
  onTetrisFlashChange,
  onHzDisplayChange,
}: ControlsProps) {
  const { bindings, gameBindings, muted, tetrisFlash, hzDisplay } = usePrefs();
  // The touch lock only matters where the touch buttons can show.
  const touchScreen = useMediaQuery('(pointer: coarse)');
  const [listening, setListening] = useState<RebindableAction | null>(null);
  // Which action's controller cell is capturing (shared-five actions only).
  const [padListening, setPadListening] = useState<RebindableAction | null>(null);
  // Changes that still clash. They aren't saved until that's fixed.
  const [draftKeys, setDraftKeys] = useState<KeyBindings | null>(null);
  const [draftPad, setDraftPad] = useState<PadBindings | null>(null);
  const keys = draftKeys ?? bindings;
  const pad = draftPad ?? gameBindings.pad;
  const keyClashes = findClashes(keys);
  const padClashes = findClashes(pad);
  const clashingKeys = new Set(keyClashes.flatMap((clash) => clash.actions));
  const clashingPads = new Set(padClashes.flatMap((clash) => clash.actions));

  useKeyCapture(
    listening !== null,
    (key) => {
      const next = rebind(keys, listening!, key);
      setListening(null);
      if (findClashes(next).length > 0) {
        setDraftKeys(next);
        return;
      }
      setDraftKeys(null);
      onChange(next);
    },
    () => setListening(null),
  );

  // Browsers don't say when a controller button is pressed, so keep checking.
  useEffect(() => {
    if (!padListening) return;
    const gameAction = PLACEMENT_TO_GAME[padListening];
    if (!gameAction) return;
    let cancelled = false;
    const prev = new Map<number, PadSnapshot>();
    connectedPads().forEach((pad, i) => prev.set(i, snapshotPad(pad)));
    const poll = () => {
      if (cancelled) return;
      const pads = connectedPads();
      for (let i = 0; i < pads.length; i++) {
        const before = prev.get(i);
        prev.set(i, snapshotPad(pads[i]));
        if (!before) continue;
        const control = detectNewPress(pads[i], before);
        if (control) {
          const next = { ...pad, [gameAction]: control };
          setPadListening(null);
          if (findClashes(next).length > 0) {
            setDraftPad(next);
          } else {
            setDraftPad(null);
            onPadChange?.(next);
          }
          return;
        }
      }
      requestAnimationFrame(poll);
    };
    const raf = requestAnimationFrame(poll);
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPadListening(null);
    };
    window.addEventListener('keydown', onEscape);
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onEscape);
    };
  }, [padListening, pad, onPadChange]);

  return (
    <section
      data-testid="view-controls"
      aria-label={controlsCopy.regionLabel}
      className="settings-page"
    >
      <div className="screen-heading">
        <div className="screen-kicker">{controlsCopy.kicker}</div>
        <h1 className="screen-title">{controlsCopy.title}</h1>
      </div>

      <div className="info-banner">
        {controlsCopy.infoBannerPrefix}
        <span className="info-banner-strong">{controlsCopy.infoBannerStrong}</span>
        {controlsCopy.infoBannerSuffix}
      </div>

      {keyClashes.length + padClashes.length > 0 ? (
        <div role="alert" className="controls-conflict" data-testid="controls-conflict">
          {keyClashes.map(({ key, actions }) => (
            <p key={`key-${key}`}>
              {controlsCopy.clashMessage(
                keyLabel(key),
                actions.map((action) => LABELS[action]),
              )}
            </p>
          ))}
          {padClashes.map(({ key, actions }) => (
            <p key={`pad-${key}`}>
              {controlsCopy.clashMessage(
                padControlLabel(key),
                actions.map((action) => LABELS[GAME_TO_PLACEMENT[action]]),
              )}
            </p>
          ))}
          <p>{controlsCopy.clashUnsaved}</p>
        </div>
      ) : null}

      <div className="panel-hard settings-panel">
        <div className="settings-grid">
          <div className="settings-head">{controlsCopy.colAction}</div>
          <div className="settings-head settings-center">{controlsCopy.colKeyboard}</div>
          <div className="settings-head settings-center">{controlsCopy.colController}</div>
          {ACTIONS.map(({ action, label }) => {
            const isListening = listening === action;
            const gameAction = PLACEMENT_TO_GAME[action];
            const isPadListening = padListening === action;
            return (
              <div key={action} className="settings-row" data-testid={`control-${action}`}>
                <div className="settings-action">{label}</div>
                <div className="settings-cell">
                  <button
                    type="button"
                    className={capClass('keycap', isListening, clashingKeys.has(action))}
                    aria-label={controlsCopy.rebindKeyLabel(label)}
                    aria-pressed={isListening}
                    onClick={() => {
                      setPadListening(null);
                      setListening(isListening ? null : action);
                    }}
                  >
                    {isListening ? controlsCopy.pressEllipsis : keyLabel(keys[action])}
                  </button>
                </div>
                <div className="settings-cell">
                  {gameAction ? (
                    <button
                      type="button"
                      className={capClass('padcap', isPadListening, clashingPads.has(gameAction))}
                      aria-label={controlsCopy.rebindPadLabel(label)}
                      aria-pressed={isPadListening}
                      onClick={() => {
                        setListening(null);
                        setPadListening(isPadListening ? null : action);
                      }}
                    >
                      {isPadListening
                        ? controlsCopy.pressEllipsis
                        : padControlLabel(pad[gameAction])}
                    </button>
                  ) : (
                    <span className="settings-nopad">-</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="panel-hard settings-panel">
        <div className="settings-section-head">{controlsCopy.soundDisplaySectionHead}</div>
        <ToggleRow
          testId="control-sound"
          name={controlsCopy.soundName}
          desc={controlsCopy.soundDesc}
          checked={!muted}
          onChange={(checked) => onMutedChange(!checked)}
          onCopy={controlsCopy.toggleOn}
          offCopy={controlsCopy.toggleOff}
        />
        <ToggleRow
          testId="control-flash"
          name={controlsCopy.tetrisFlashName}
          desc={controlsCopy.tetrisFlashDesc}
          checked={tetrisFlash}
          onChange={onTetrisFlashChange}
          onCopy={controlsCopy.toggleOn}
          offCopy={controlsCopy.toggleOff}
        />
        <ToggleRow
          testId="control-hz-display"
          name={controlsCopy.hzDisplayName}
          desc={controlsCopy.hzDisplayDesc}
          checked={hzDisplay}
          onChange={onHzDisplayChange}
          onCopy={controlsCopy.toggleOn}
          offCopy={controlsCopy.toggleOff}
        />
      </div>
      {touchScreen ? <TouchLockPicker /> : null}
    </section>
  );
}
