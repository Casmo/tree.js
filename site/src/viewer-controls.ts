// The Viewer's controls under its canvas: a Style switch, New Seed, the Growth, Season, Time of Day and
// Snow Cover sliders, and the Wind and Fruit toggles (Fruit only for a Species that bears Fruit).
// They only report what the visitor changed (`onChange`); the page owns the state and calls `update`.
import { STYLE_NAMES, styleLabel } from '@casmo/tree.js';
import { timeOfDayLabel } from './time-of-day';
import { growthLabel, seasonLabel, snowLabel, type ViewerState } from './viewer-state';

export interface ViewerControls {
  /** The `<div role="group" aria-label="Viewer">` holding every control. */
  element: HTMLElement;
  /** Shows `state` in the controls (without reporting a change). */
  update(state: ViewerState): void;
}

export interface ViewerControlsOptions {
  /** Whether the Species bears Fruit (else there is no Fruit toggle). */
  fruit: boolean;
}

function slider(name: string, label: string, { max = 1, step = 0.01 } = {}): { field: HTMLElement; input: HTMLInputElement; output: HTMLOutputElement } {
  const field = document.createElement('div');
  field.className = 'viewer-slider';
  const id = `viewer-${name}`;
  field.innerHTML = `<div class="viewer-slider-head"><label for="${id}">${label}</label><output for="${id}"></output></div>
<input id="${id}" name="${name}" type="range" min="0" max="${max}" step="${step}" />`;
  return { field, input: field.querySelector('input')!, output: field.querySelector('output')! };
}

function toggle(name: string, label: string): { field: HTMLElement; input: HTMLInputElement } {
  const field = document.createElement('label');
  field.className = `viewer-toggle viewer-${name}`;
  field.innerHTML = `<input name="${name}" type="checkbox" role="switch" /><span>${label}</span>`;
  return { field, input: field.querySelector('input')! };
}

/** Builds the controls for `state`; `onChange` gets what the visitor changed, or 'new-seed'. */
export function createViewerControls(
  state: ViewerState,
  onChange: (change: Partial<ViewerState> | 'new-seed') => void,
  options: ViewerControlsOptions,
): ViewerControls {
  const element = document.createElement('div');
  element.className = 'viewer-controls';
  element.setAttribute('role', 'group');
  element.setAttribute('aria-label', 'Viewer');

  const row = document.createElement('div');
  row.className = 'viewer-row';
  row.innerHTML = `<label class="viewer-style"><span>Style</span><select name="style">${STYLE_NAMES.map(
    (name) => `<option value="${name}">${styleLabel(name)}</option>`,
  ).join('')}</select></label>
<button class="viewer-new-seed" type="button">New Seed</button><span class="viewer-seed" aria-live="polite"></span>`;
  const style = row.querySelector('select')!;
  const seed = row.querySelector<HTMLElement>('.viewer-seed')!;
  style.addEventListener('change', () => onChange({ style: style.value as ViewerState['style'] }));
  row.querySelector('button')!.addEventListener('click', () => onChange('new-seed'));

  const growth = slider('growth', 'Growth');
  const season = slider('season', 'Season');
  growth.input.addEventListener('input', () => onChange({ growth: growth.input.valueAsNumber }));
  season.input.addEventListener('input', () => onChange({ season: season.input.valueAsNumber }));
  const time = slider('time', 'Time of Day', { max: 24, step: 0.25 });
  const snow = slider('snow', 'Snow Cover');
  time.input.addEventListener('input', () => onChange({ timeOfDay: time.input.valueAsNumber }));
  snow.input.addEventListener('input', () => onChange({ snow: snow.input.valueAsNumber }));

  const toggles = document.createElement('div');
  toggles.className = 'viewer-row viewer-toggles';
  const wind = toggle('wind', 'Wind');
  wind.input.addEventListener('change', () => onChange({ wind: wind.input.checked }));
  toggles.append(wind.field);
  const fruit = options.fruit ? toggle('fruit', 'Fruit') : undefined;
  if (fruit) {
    fruit.input.addEventListener('change', () => onChange({ fruit: fruit.input.checked }));
    toggles.append(fruit.field);
  }
  element.append(row, growth.field, season.field, time.field, snow.field, toggles);

  function update(state: ViewerState): void {
    style.value = state.style;
    seed.textContent = `Seed ${state.seed}`;
    wind.input.checked = state.wind;
    if (fruit) fruit.input.checked = state.fruit;
    for (const [{ input, output }, value, text] of [
      [growth, state.growth, growthLabel(state.growth)],
      [season, state.season, seasonLabel(state.season)],
      [time, state.timeOfDay, timeOfDayLabel(state.timeOfDay)],
      [snow, state.snow, snowLabel(state.snow)],
    ] as const) {
      if (input.valueAsNumber !== value) input.value = String(value);
      input.setAttribute('aria-valuetext', text);
      output.textContent = text;
    }
  }
  update(state);
  return { element, update };
}
