import {untracked} from '@dnd-kit/state';

import type {DragOperation} from '../manager/index.ts';

import type {Collision, Collisions} from './types.ts';
import type {CollisionTarget} from './targets.ts';
import {sortCollisions} from './utilities.ts';

/**
 * Runs each target's collision detector and collects the positive results.
 *
 * Detection is the only step that knows about detectors; callers hand in the
 * already-filtered targets and receive raw, unsorted collisions.
 */
export function detectCollisions(
  targets: CollisionTarget[],
  dragOperation: DragOperation<any, any>
): Collisions {
  const collisions: Collision[] = [];

  for (const {droppable, detector} of targets) {
    // Force collisions to be recomputed when the shape changes
    void droppable.shape;

    const collision = untracked(() =>
      detector({
        droppable,
        dragOperation,
      })
    );

    if (collision) {
      if (droppable.collisionPriority != null) {
        collision.priority = droppable.collisionPriority;
      }

      collisions.push(collision);
    }
  }

  return collisions;
}

/**
 * Orders detected collisions by priority.
 *
 * Sorting is kept separate from detection so alternative algorithms only have
 * to supply their own ordering rule.
 */
export function orderCollisions(collisions: Collision[]): Collisions {
  return [...collisions].sort(sortCollisions);
}
