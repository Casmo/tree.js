// Climber (ADR 0038): the fields of a Climber's `climber` Habit Block, how its Species climbs. The Twining
// fields show for Twiners only. Climber Mode and the Reach limit are runtime options in the Preview panel,
// so they never land in a Species. A field edit makes a fresh Climber (routed off the main thread, with a
// "routing…" badge over the preview meanwhile).
import type { ClimbingWay } from '@casmo/tree.js';
import { withClimbingWay } from '../habit-blocks';
import { CLIMBER_FIELDS, CLIMBING_WAY_LABELS, TWINING_FIELDS } from './fields';
import { choiceControl, fieldControl } from './controls';
import type { Panel } from './types';

export const climberPanel: Panel = {
  id: 'climber',
  title: 'Climber',
  habits: ['climber'],
  render(context) {
    const root = document.createElement('div');
    const [climbs, ...fields] = CLIMBER_FIELDS;
    // Switching to or from Twining adds or drops the Twining block (it is for Twiners only).
    const way = choiceControl(context, {
      id: climbs!.path,
      label: climbs!.label,
      choices: Object.keys(CLIMBING_WAY_LABELS),
      labels: CLIMBING_WAY_LABELS,
      get: (state) => (state.definition.habit === 'climber' ? state.definition.climber.climbs : ''),
      set: (store, value) => {
        const { definition } = store.state;
        if (definition.habit === 'climber') store.set({ definition: withClimbingWay(definition, value as ClimbingWay) });
      },
    });
    const twining = document.createElement('fieldset');
    twining.id = 'climber-twining';
    const legend = document.createElement('legend');
    legend.textContent = 'Twining';
    twining.append(legend, ...TWINING_FIELDS.map((field) => fieldControl(context, field)));
    const showTwining = (): void => {
      const { definition } = context.store.state;
      twining.hidden = definition.habit !== 'climber' || definition.climber.climbs !== 'twine';
    };
    context.store.subscribe(showTwining);
    showTwining();
    root.append(way, twining, ...fields.map((field) => fieldControl(context, field)));
    return root;
  },
};
