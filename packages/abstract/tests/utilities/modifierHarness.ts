import {batch} from '@dnd-kit/state';
import {DragDropManager, Draggable, type Modifiers} from '@dnd-kit/abstract';

/**
 * Minimal harness for modifier-chain tests.
 *
 * Wires a manager and a draggable together and exposes just the operations
 * the tests care about, so individual cases no longer repeat the registration
 * and teardown scaffolding.
 */
export function createModifierHarness(options?: {
  managerModifiers?: Modifiers;
  draggableModifiers?: Modifiers;
}) {
  const manager = new DragDropManager({
    modifiers: options?.managerModifiers,
  });
  const draggable = new Draggable(
    {
      id: 'draggable',
      modifiers: options?.draggableModifiers,
      register: false,
    },
    manager
  );

  draggable.register();

  const start = (coordinates = {x: 0, y: 0}) => {
    manager.actions.start({source: draggable, coordinates});
  };

  const moveTo = (coordinates: {x: number; y: number}) => {
    batch(() => {
      manager.dragOperation.position.current = coordinates;
    });
  };

  const stop = () => manager.actions.stop();

  const flush = () => new Promise((resolve) => setTimeout(resolve, 10));

  const destroy = () => {
    draggable.destroy();
    manager.destroy();
  };

  return {
    manager,
    draggable,
    start,
    moveTo,
    stop,
    flush,
    destroy,
    get transform() {
      return manager.dragOperation.transform;
    },
  };
}
