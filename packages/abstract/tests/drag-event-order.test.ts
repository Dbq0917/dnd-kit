import {describe, expect, it} from 'bun:test';
import {
  CollisionPriority,
  CollisionType,
  DragDropManager,
  Draggable,
  Droppable,
  getCollisionTargets,
  isCollisionTarget,
  detectCollisions,
  orderCollisions,
} from '@dnd-kit/abstract';
import {Rectangle} from '@dnd-kit/geometry';
import {effects} from '@dnd-kit/state';

/** Flush microtasks so async stop/reset logic completes */
function flush() {
  return new Promise((resolve) => setTimeout(resolve, 10));
}

describe('Drag event ordering', () => {
  it('should fire dragstart before dragover when element is both draggable and droppable', async () => {
    const manager = new DragDropManager();
    const events: string[] = [];

    // Listen for all drag events
    manager.monitor.addEventListener('beforedragstart', () => {
      events.push('beforedragstart');
    });
    manager.monitor.addEventListener('dragstart', () => {
      events.push('dragstart');
    });
    manager.monitor.addEventListener('dragover', () => {
      events.push('dragover');
    });

    // Create draggable and droppable with the same id (as in the reported bug)
    const draggable = new Draggable({id: 'item', register: false}, manager);
    draggable.register();

    const droppable = new Droppable(
      {
        id: 'item',
        register: false,
        collisionDetector: ({droppable}) => ({
          id: droppable.id,
          value: 1,
          type: CollisionType.ShapeIntersection,
          priority: CollisionPriority.Normal,
        }),
      },
      manager
    );
    droppable.shape = new Rectangle(0, 0, 100, 100);
    droppable.register();

    // Mimic the Feedback plugin's behavior: it only sets the drag shape
    // when status is initialized AND not initializing (i.e., when Dragging).
    // See: packages/dom/src/core/plugins/feedback/Feedback.ts lines 136-143
    const dispose = effects(() => {
      const {status} = manager.dragOperation;

      if (status.initialized && !status.initializing) {
        manager.dragOperation.shape = new Rectangle(0, 0, 100, 100);
      }
    });

    // Start drag operation
    manager.actions.start({
      source: draggable,
      coordinates: {x: 50, y: 50},
    });

    // Wait for renderer.rendering promise to resolve
    await flush();

    // dragstart must come before dragover
    const dragStartIndex = events.indexOf('dragstart');
    const dragOverIndex = events.indexOf('dragover');

    expect(dragStartIndex).not.toBe(-1);
    expect(dragOverIndex).not.toBe(-1);
    expect(dragStartIndex).toBeLessThan(dragOverIndex);

    // Clean up
    manager.actions.stop();
    await flush();
    dispose();
    draggable.destroy();
    droppable.destroy();
    manager.destroy();
  });
});

describe('Collision pipeline boundaries', () => {
  const detector = ({droppable: entry}: any) => ({
    id: entry.id,
    value: 1,
    type: CollisionType.ShapeIntersection,
    priority: CollisionPriority.Normal,
  });

  function setup() {
    const manager = new DragDropManager();
    const source = new Draggable({id: 'source', register: false}, manager);
    source.register();

    const active = new Droppable(
      {id: 'active', collisionDetector: detector, register: false},
      manager
    );
    const disabled = new Droppable(
      {
        id: 'disabled',
        collisionDetector: detector,
        disabled: true,
        register: false,
      },
      manager
    );
    const noDetector = new Droppable(
      {
        id: 'no-detector',
        collisionDetector: undefined as any,
        register: false,
      },
      manager
    );

    active.register();
    disabled.register();
    noDetector.register();

    return {manager, source, active, disabled, noDetector};
  }

  it('filters participation independently of the detector algorithm', () => {
    const {manager, source, active, disabled, noDetector} = setup();

    const targets = getCollisionTargets(manager.registry.droppables, source);

    expect(targets.map(({droppable}) => droppable.id)).toEqual(['active']);
    expect(isCollisionTarget(disabled, source)).toBe(false);
    expect(isCollisionTarget(noDetector, source)).toBe(false);
    expect(isCollisionTarget(active, source)).toBe(true);

    source.destroy();
    active.destroy();
    disabled.destroy();
    noDetector.destroy();
    manager.destroy();
  });

  it('lets a caller-provided detector override every droppable detector', () => {
    const {manager, source, active} = setup();
    const override = ({droppable: entry}: any) => ({
      id: entry.id,
      value: 42,
      type: CollisionType.Collision,
      priority: CollisionPriority.High,
    });

    const targets = getCollisionTargets(
      manager.registry.droppables,
      source,
      override
    );

    expect(targets).toHaveLength(1);
    expect(targets[0].detector).toBe(override);
    expect(targets[0].droppable.id).toBe(active.id);

    source.destroy();
    active.destroy();
    manager.destroy();
  });

  it('detects and orders collisions as separate steps', () => {
    const manager = new DragDropManager();
    const source = new Draggable({id: 'source', register: false}, manager);
    source.register();
    manager.actions.start({source, coordinates: {x: 0, y: 0}});

    const low = new Droppable(
      {
        id: 'low',
        collisionDetector: () => ({
          id: 'low',
          value: 1,
          type: CollisionType.Collision,
          priority: CollisionPriority.Low,
        }),
        register: false,
      },
      manager
    );
    const high = new Droppable(
      {
        id: 'high',
        collisionDetector: () => ({
          id: 'high',
          value: 1,
          type: CollisionType.Collision,
          priority: CollisionPriority.High,
        }),
        register: false,
      },
      manager
    );

    low.register();
    high.register();

    const targets = getCollisionTargets(manager.registry.droppables, source);
    const detected = detectCollisions(targets, manager.dragOperation);

    expect(detected.map(({id}) => id).sort()).toEqual(['high', 'low']);

    const ordered = orderCollisions(detected);

    expect(ordered.map(({id}) => id)).toEqual(['high', 'low']);
    // Ordering must not mutate the raw detection output.
    expect(detected.map(({id}) => id).sort()).toEqual(['high', 'low']);

    source.destroy();
    low.destroy();
    high.destroy();
    manager.destroy();
  });
});
