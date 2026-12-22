/**
 * Checks the Controls panel behavior: shows the current key for each action, captures a fresh
 * keypress into a rebind, lets a rebind clash for a moment so two keys or pad buttons can be
 * swapped, and toggles the sound pref.
 */

// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DEFAULT_BINDINGS, type KeyBindings } from '../board/index.js';
import { DEFAULT_PAD_BINDINGS, gameBindingsFrom, type PadBindings } from '../game/game-bindings.js';
import { PrefsProvider } from '../prefs/index.js';
import { Controls } from './Controls.js';

import '@testing-library/jest-dom/vitest';

afterEach(() => cleanup());

const noMute = { onMutedChange: () => {} };

/** Render Controls under a PrefsProvider carrying the given bindings/mute/flash/hz-display. */
function renderControls(
  props: {
    onChange: (b: KeyBindings) => void;
    onMutedChange?: (m: boolean) => void;
    onTetrisFlashChange?: (enabled: boolean) => void;
    onHzDisplayChange?: (enabled: boolean) => void;
  },
  prefs: {
    bindings?: KeyBindings;
    muted?: boolean;
    tetrisFlash?: boolean;
    hzDisplay?: boolean;
  } = {},
) {
  return render(
    <PrefsProvider
      bindings={prefs.bindings ?? DEFAULT_BINDINGS}
      muted={prefs.muted ?? false}
      tetrisFlash={prefs.tetrisFlash ?? true}
      hzDisplay={prefs.hzDisplay ?? false}
    >
      <Controls
        onChange={props.onChange}
        onMutedChange={props.onMutedChange ?? (() => {})}
        onTetrisFlashChange={props.onTetrisFlashChange ?? (() => {})}
        onHzDisplayChange={props.onHzDisplayChange ?? (() => {})}
      />
    </PrefsProvider>,
  );
}

describe('Controls panel', () => {
  it('shows the current key for each action', () => {
    renderControls({ onChange: vi.fn(), ...noMute });
    expect(screen.getByLabelText('Rebind Rotate clockwise')).toHaveTextContent('X');
    expect(screen.getByLabelText('Rebind Move left')).toHaveTextContent('←');
  });

  it('rebinds an action to a freshly pressed key', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    renderControls({ onChange, ...noMute });

    await user.click(screen.getByLabelText('Rebind Rotate clockwise'));
    expect(screen.getByLabelText('Rebind Rotate clockwise')).toHaveTextContent('Press…');

    await user.keyboard('k');
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0][0]['rotate-cw']).toBe('k');
  });

  it('toggles the result sound, defaulting to on', async () => {
    const user = userEvent.setup();
    const onMutedChange = vi.fn();
    renderControls({ onChange: vi.fn(), onMutedChange }, { muted: false });
    const toggle = screen.getByTestId('control-sound').querySelector('input')!;
    expect(toggle).toBeChecked(); // sound on by default
    await user.click(toggle);
    expect(onMutedChange).toHaveBeenCalledWith(true);
  });

  it('toggles the tetris flash, defaulting to on', async () => {
    const user = userEvent.setup();
    const onTetrisFlashChange = vi.fn();
    renderControls({ onChange: vi.fn(), ...noMute, onTetrisFlashChange }, { tetrisFlash: true });
    const toggle = screen.getByTestId('control-flash').querySelector('input')!;
    expect(toggle).toBeChecked(); // flash on by default
    await user.click(toggle);
    expect(onTetrisFlashChange).toHaveBeenCalledWith(false);
  });

  it('toggles the tap speed display, defaulting to off', async () => {
    const user = userEvent.setup();
    const onHzDisplayChange = vi.fn();
    renderControls({ onChange: vi.fn(), ...noMute, onHzDisplayChange }, { hzDisplay: false });
    const toggle = screen.getByTestId('control-hz-display').querySelector('input')!;
    expect(toggle).not.toBeChecked(); // off by default
    await user.click(toggle);
    expect(onHzDisplayChange).toHaveBeenCalledWith(true);
  });

  it('keeps all three toggles in the one Sound and display box', () => {
    renderControls({ onChange: vi.fn(), ...noMute });
    expect(screen.getByText('Sound and display')).toBeInTheDocument();
    const box = (id: string) => screen.getByTestId(id).closest('.settings-panel');
    expect(box('control-sound')).not.toBeNull();
    expect(box('control-flash')).toBe(box('control-sound'));
    expect(box('control-hz-display')).toBe(box('control-sound'));
  });

  it('offers a controller cell only for actions with an NES counterpart', () => {
    renderControls({ onChange: vi.fn(), ...noMute });
    expect(screen.getByLabelText('Rebind Rotate clockwise controller button')).toBeInTheDocument();
    expect(screen.getByLabelText('Rebind Move left controller button')).toBeInTheDocument();
    expect(
      screen.queryByLabelText('Rebind Confirm placement controller button'),
    ).not.toBeInTheDocument();
    expect(screen.getByTestId('control-confirm')).toHaveTextContent('-');
  });

  it('swaps two keys in two presses, saving only once the clash is gone', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<SavingControls onChange={onChange} />);

    await user.click(screen.getByLabelText('Rebind Move left'));
    await user.keyboard('z');
    expect(screen.getByLabelText('Rebind Move left')).toHaveTextContent('Z');
    expect(screen.getByLabelText('Rebind Move left')).toHaveClass('keycap-clash');
    expect(screen.getByLabelText('Rebind Rotate counter-clockwise')).toHaveClass('keycap-clash');
    expect(screen.getByTestId('controls-conflict')).toHaveTextContent(
      '"Z" is bound to Move left and Rotate counter-clockwise.',
    );
    expect(onChange).not.toHaveBeenCalled();

    await user.click(screen.getByLabelText('Rebind Rotate counter-clockwise'));
    await user.keyboard('{ArrowLeft}');
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0][0]).toMatchObject({
      'move-left': 'z',
      'rotate-ccw': 'ArrowLeft',
    });
    expect(screen.queryByTestId('controls-conflict')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Rebind Move left')).not.toHaveClass('keycap-clash');
  });

  it('drops an unfixed clash on leaving, keeping the last saved keys', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const { unmount } = render(<SavingControls onChange={onChange} />);

    await user.click(screen.getByLabelText('Rebind Rotate clockwise'));
    await user.keyboard('k');
    await user.click(screen.getByLabelText('Rebind Move left'));
    await user.keyboard('z');
    expect(onChange).toHaveBeenCalledTimes(1);
    unmount();

    // Coming back shows the saved keys: the clean change stuck, the clash did not.
    renderControls({ onChange: vi.fn(), ...noMute }, { bindings: onChange.mock.calls[0][0] });
    expect(screen.getByLabelText('Rebind Rotate clockwise')).toHaveTextContent('K');
    expect(screen.getByLabelText('Rebind Move left')).toHaveTextContent('←');
    expect(screen.queryByTestId('controls-conflict')).not.toBeInTheDocument();
  });

  describe('controller buttons', () => {
    let pad: { buttons: { pressed: boolean }[]; axes: number[] };
    const press = async (button: number) => {
      pad.buttons[button].pressed = true;
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 30));
      });
      pad.buttons[button].pressed = false;
    };

    beforeEach(() => {
      pad = { buttons: Array.from({ length: 4 }, () => ({ pressed: false })), axes: [] };
      vi.stubGlobal('navigator', { ...navigator, getGamepads: () => [pad] });
      vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) =>
        setTimeout(() => cb(0), 1),
      );
      vi.stubGlobal('cancelAnimationFrame', (id: number) => clearTimeout(id));
    });
    afterEach(() => vi.unstubAllGlobals());

    it('swaps two pad buttons in two presses, saving only once the clash is gone', async () => {
      const user = userEvent.setup();
      const onPadChange = vi.fn();
      render(
        <SavingControls
          onChange={vi.fn()}
          onPadChange={onPadChange}
          pad={{ ...DEFAULT_PAD_BINDINGS, a: 'b0', b: 'b1' }}
        />,
      );
      const cw = () => screen.getByLabelText('Rebind Rotate clockwise controller button');
      const ccw = () => screen.getByLabelText('Rebind Rotate counter-clockwise controller button');

      await user.click(cw());
      await press(1);
      expect(cw()).toHaveTextContent('Button 1');
      expect(cw()).toHaveClass('keycap-clash');
      expect(ccw()).toHaveClass('keycap-clash');
      expect(screen.getByTestId('controls-conflict')).toHaveTextContent(
        '"Button 1" is bound to Rotate clockwise and Rotate counter-clockwise.',
      );
      expect(onPadChange).not.toHaveBeenCalled();

      await user.click(ccw());
      await press(0);
      expect(onPadChange).toHaveBeenCalledTimes(1);
      expect(onPadChange.mock.calls[0][0]).toMatchObject({ a: 'b1', b: 'b0' });
      expect(screen.queryByTestId('controls-conflict')).not.toBeInTheDocument();
    });
  });
});

function SavingControls(props: {
  onChange: (b: KeyBindings) => void;
  onPadChange?: (p: PadBindings) => void;
  pad?: PadBindings;
}) {
  const [bindings, setBindings] = useState(DEFAULT_BINDINGS);
  const [pad, setPad] = useState(props.pad ?? DEFAULT_PAD_BINDINGS);
  return (
    <PrefsProvider bindings={bindings} gameBindings={gameBindingsFrom(bindings, pad)} muted={false}>
      <Controls
        onChange={(next) => {
          props.onChange(next);
          setBindings(next);
        }}
        onPadChange={(next) => {
          props.onPadChange?.(next);
          setPad(next);
        }}
        onMutedChange={() => {}}
        onTetrisFlashChange={() => {}}
        onHzDisplayChange={() => {}}
      />
    </PrefsProvider>
  );
}
