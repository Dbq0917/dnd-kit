import {describe, expect, it} from 'bun:test';
import {
  DragDropManager,
  Modifier,
  Draggable,
  configure,
} from '@dnd-kit/abstract';

import {createModifierHarness} from './utilities/modifierHarness.ts';

class ClampXModifier extends Modifier {
  public apply(operation: Parameters<Modifier['apply']>[0]) {
    return {x: 0, y: operation.transform.y};
  }
}

class ClampYModifier extends Modifier {
  public apply(operation: Parameters<Modifier['apply']>[0]) {
    return {x: operation.transform.x, y: 0};
  }
}

/** Records the transform each modifier receives and returns it unchanged. */
class RecordingModifier extends Modifier {
  public static readonly log: string[] = [];

  constructor(
    manager: DragDropManager<any, any>,
    public options?: {label?: string}
  ) {
    super(manager, options);
  }

  public apply(operation: Parameters<Modifier['apply']>[0]) {
    const label = this.options?.label ?? 'recorder';

    RecordingModifier.log.push(label);

    return operation.transform;
  }
}

/** Offsets the transform so ordering effects are observable. */
class OffsetModifier extends Modifier {
  constructor(
    manager: DragDropManager<any, any>,
    public options?: {x?: number; y?: number}
  ) {
    super(manager, options);
  }

  public apply(operation: Parameters<Modifier['apply']>[0]) {
    return {
      x: operation.transform.x + (this.options?.x ?? 0),
      y: operation.transform.y + (this.options?.y ?? 0),
    };
  }
}

describe('Manager-level modifiers', () => {
  it('should apply manager modifiers when draggable has none', () => {
    const harness = createModifierHarness({
      managerModifiers: [ClampXModifier],
    });

    harness.start();
    harness.moveTo({x: 100, y: 50});

    expect(harness.transform).toEqual({x: 0, y: 50});

    harness.destroy();
  });

  it('should apply configured manager modifiers', () => {
    const harness = createModifierHarness({
      managerModifiers: [configure(ClampXModifier, {})],
    });

    harness.start();
    harness.moveTo({x: 100, y: 50});

    expect(harness.transform).toEqual({x: 0, y: 50});

    harness.destroy();
  });

  it('should prefer draggable modifiers over manager modifiers', () => {
    const harness = createModifierHarness({
      managerModifiers: [ClampXModifier],
      draggableModifiers: [ClampYModifier],
    });

    harness.start();
    harness.moveTo({x: 100, y: 50});

    expect(harness.transform).toEqual({x: 100, y: 0});

    harness.destroy();
  });
});

describe('Modifier chain ordering', () => {
  it('should run draggable modifiers in registration order', () => {
    RecordingModifier.log.length = 0;

    const harness = createModifierHarness({
      draggableModifiers: [
        configure(RecordingModifier, {label: 'first'}),
        configure(RecordingModifier, {label: 'second'}),
      ],
    });

    harness.start();
    harness.moveTo({x: 100, y: 50});

    // Reading the transform runs the modifier chain.
    expect(harness.transform).toEqual({x: 100, y: 50});

    // Every recompute must visit the modifiers in registration order.
    expect(RecordingModifier.log).toEqual(['first', 'second']);

    harness.destroy();
  });

  it('should feed the output of each modifier into the next one', () => {
    const harness = createModifierHarness({
      draggableModifiers: [
        configure(OffsetModifier, {x: 10, y: 0}),
        configure(OffsetModifier, {x: 0, y: 20}),
      ],
    });

    harness.start();
    harness.moveTo({x: 100, y: 50});

    expect(harness.transform).toEqual({x: 110, y: 70});

    harness.destroy();
  });

  it('should preserve order when the modifier chain is rebuilt mid-drag', () => {
    const harness = createModifierHarness({
      draggableModifiers: [
        configure(OffsetModifier, {x: 1}),
        configure(OffsetModifier, {x: 10}),
      ],
    });

    harness.start();
    harness.moveTo({x: 0, y: 0});
    expect(harness.transform).toEqual({x: 11, y: 0});

    harness.draggable.modifiers = [
      configure(OffsetModifier, {x: 100}),
      configure(OffsetModifier, {x: 1000}),
    ];
    harness.moveTo({x: 0, y: 0});

    expect(harness.transform).toEqual({x: 1100, y: 0});

    harness.destroy();
  });
});

describe('Manager modifier lifecycle', () => {
  it('should not destroy manager modifiers when drag starts', () => {
    let destroyCount = 0;

    class TrackedModifier extends ClampXModifier {
      public destroy() {
        destroyCount++;
        super.destroy();
      }
    }

    const harness = createModifierHarness({
      managerModifiers: [TrackedModifier],
    });

    harness.start();

    expect(destroyCount).toBe(0);

    harness.destroy();
  });

  it('should not destroy manager modifiers when drag stops', async () => {
    let destroyCount = 0;

    class TrackedModifier extends ClampXModifier {
      public destroy() {
        destroyCount++;
        super.destroy();
      }
    }

    const harness = createModifierHarness({
      managerModifiers: [TrackedModifier],
    });

    harness.start();
    harness.stop();
    await harness.flush();

    expect(destroyCount).toBe(0);

    harness.destroy();
  });

  it('should keep manager modifiers working across multiple drags', async () => {
    const harness = createModifierHarness({
      managerModifiers: [ClampXModifier],
    });

    // First drag
    harness.start();
    harness.moveTo({x: 100, y: 50});
    expect(harness.transform).toEqual({x: 0, y: 50});

    harness.stop();
    await harness.flush();

    // Second drag — manager modifiers must still be active
    harness.start();
    harness.moveTo({x: 200, y: 75});
    expect(harness.transform).toEqual({x: 0, y: 75});

    harness.destroy();
  });

  it('should destroy per-operation modifiers when draggable modifiers change mid-drag', () => {
    let destroyCount = 0;

    class TrackedModifier extends ClampXModifier {
      public destroy() {
        destroyCount++;
        super.destroy();
      }
    }

    const harness = createModifierHarness({
      draggableModifiers: [TrackedModifier],
    });

    harness.start();
    expect(destroyCount).toBe(0);

    // Changing the draggable's modifiers mid-drag triggers the effect,
    // which should destroy the old per-operation instances
    harness.draggable.modifiers = [ClampYModifier];

    expect(destroyCount).toBe(1);

    harness.destroy();
  });

  it('should destroy per-operation modifiers when switching to manager modifiers mid-drag', () => {
    let destroyCount = 0;

    class TrackedModifier extends ClampXModifier {
      public destroy() {
        destroyCount++;
        super.destroy();
      }
    }

    const harness = createModifierHarness({
      managerModifiers: [ClampYModifier],
      draggableModifiers: [TrackedModifier],
    });

    harness.start();
    expect(destroyCount).toBe(0);

    // Removing draggable modifiers should fall back to manager modifiers
    // and destroy the per-operation instances
    harness.draggable.modifiers = undefined;

    expect(destroyCount).toBe(1);

    // Manager modifiers should now be active
    harness.moveTo({x: 100, y: 50});
    expect(harness.transform).toEqual({x: 100, y: 0});

    harness.destroy();
  });

  it('should not destroy manager modifiers when different draggables are used', async () => {
    let destroyCount = 0;

    class TrackedModifier extends ClampXModifier {
      public destroy() {
        destroyCount++;
        super.destroy();
      }
    }

    const manager = new DragDropManager({modifiers: [TrackedModifier]});
    const draggableA = new Draggable({id: 'a', register: false}, manager);
    const draggableB = new Draggable({id: 'b', register: false}, manager);
    draggableA.register();
    draggableB.register();

    // First drag with draggable A
    manager.actions.start({source: draggableA, coordinates: {x: 0, y: 0}});
    manager.actions.stop();
    await new Promise((resolve) => setTimeout(resolve, 10));

    expect(destroyCount).toBe(0);

    // Second drag with draggable B
    manager.actions.start({source: draggableB, coordinates: {x: 0, y: 0}});
    expect(destroyCount).toBe(0);

    draggableA.destroy();
    draggableB.destroy();
    manager.destroy();
  });

  it('keeps one resident manager instance but rebuilds per-drag instances', async () => {
    let residentDestroyCount = 0;

    class ResidentModifier extends ClampXModifier {
      public destroy() {
        residentDestroyCount++;
        super.destroy();
      }
    }

    let operationDestroyCount = 0;

    class OperationModifier extends ClampYModifier {
      public destroy() {
        operationDestroyCount++;
        super.destroy();
      }
    }

    const manager = new DragDropManager({modifiers: [ResidentModifier]});
    const resident = manager.modifiers[0];
    const plain = new Draggable({id: 'plain', register: false}, manager);
    plain.register();

    // Manager modifiers are a single resident instance reused across drags.
    manager.actions.start({
      source: plain,
      coordinates: {x: 0, y: 0},
    });
    expect(manager.modifiers[0]).toBe(resident);
    expect(manager.dragOperation.modifiers[0]).toBe(resident);
    manager.actions.stop();
    await new Promise((resolve) => setTimeout(resolve, 10));
    plain.destroy();

    const draggable = new Draggable(
      {id: 'owned', modifiers: [OperationModifier], register: false},
      manager
    );
    draggable.register();

    manager.actions.start({source: draggable, coordinates: {x: 0, y: 0}});
    const firstOperationInstance = manager.dragOperation.modifiers[0];
    expect(firstOperationInstance).toBeInstanceOf(OperationModifier);

    manager.actions.stop();
    await new Promise((resolve) => setTimeout(resolve, 10));

    // Every new drag rebuilds the draggable's own instances.
    manager.actions.start({source: draggable, coordinates: {x: 0, y: 0}});
    const secondOperationInstance = manager.dragOperation.modifiers[0];
    expect(secondOperationInstance).not.toBe(firstOperationInstance);
    expect(operationDestroyCount).toBe(1);

    // The resident instance survives every rebuild untouched.
    expect(manager.modifiers[0]).toBe(resident);
    expect(residentDestroyCount).toBe(0);

    draggable.destroy();
    manager.destroy();
  });
});
