import type {Draggable, Droppable} from '../entities/index.ts';

import type {CollisionDetector} from './types.ts';

/**
 * A droppable that participates in collision detection for the current drag,
 * paired with the detector that should evaluate it.
 */
export interface CollisionTarget<U extends Droppable = Droppable> {
  droppable: U;
  detector: CollisionDetector;
}

/**
 * Determines whether a droppable participates in collision detection for the
 * given drag source.
 *
 * This is the single source of truth for participation rules so sensors and
 * the collision observer cannot drift apart and silently skip entries.
 */
export function isCollisionTarget(
  droppable: Droppable,
  source: Draggable | null
): boolean {
  if (droppable.disabled) {
    return false;
  }

  if (source && !droppable.accepts(source)) {
    return false;
  }

  return droppable.collisionDetector != null;
}

/**
 * Resolves the detector responsible for evaluating a droppable.
 *
 * A caller-provided detector takes precedence over the droppable's own
 * detector, allowing callers to swap the collision algorithm without touching
 * any individual entity.
 */
export function resolveCollisionDetector(
  droppable: Droppable,
  collisionDetector?: CollisionDetector
): CollisionDetector | undefined {
  return collisionDetector ?? droppable.collisionDetector;
}

/**
 * Filters a list of droppables down to the ones that participate in the
 * current drag and pairs each with the detector that should evaluate it.
 *
 * Entries lacking a detector are excluded here, before any detection runs, so
 * callers can reason about participation independently of the algorithm.
 */
export function getCollisionTargets<U extends Droppable>(
  entries: Iterable<U>,
  source: Draggable | null,
  collisionDetector?: CollisionDetector
): CollisionTarget<U>[] {
  const targets: CollisionTarget<U>[] = [];

  for (const droppable of entries) {
    if (!isCollisionTarget(droppable, source)) {
      continue;
    }

    const detector = resolveCollisionDetector(droppable, collisionDetector);

    if (!detector) {
      continue;
    }

    targets.push({droppable, detector});
  }

  return targets;
}
