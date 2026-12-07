import {effect, untracked, type CleanupFunction} from '@dnd-kit/state';

import type {DragDropManager} from '../manager/manager.ts';
import {descriptor} from '../plugins/utilities.ts';

import type {Modifier, Modifiers} from './modifier.ts';

/**
 * Owns the reactive lifecycle of the modifiers applied to a drag operation.
 *
 * Two distinct sets of modifiers exist at any given time:
 *
 * - Manager modifiers: long-lived instances owned by the manager's registry.
 *   They are created once and reused across every drag operation.
 * - Operation modifiers: per-drag instances derived from the source draggable.
 *   They are rebuilt whenever the source (or its modifier configuration)
 *   changes, and the previous instances are destroyed before replacement.
 *
 * Keeping that ownership boundary in one place makes it impossible to merge
 * the two teardown paths and accidentally destroy a manager-owned instance.
 */
export class ModifierManager<T extends DragDropManager<any, any>> {
  constructor(private manager: T) {}

  #instances: Modifier[] = [];

  #ownsInstances = false;

  /**
   * Starts synchronizing `dragOperation.modifiers` with the active source.
   *
   * @returns A cleanup function that tears down any operation-owned instances
   * and stops reacting to source changes.
   */
  public bind(): CleanupFunction {
    const dispose = effect(() => {
      const sourceModifiers = this.manager.dragOperation.source?.modifiers;

      if (!sourceModifiers) {
        this.#useManagerModifiers();
        return;
      }

      this.#useOperationModifiers(sourceModifiers);
    });

    return () => {
      dispose();
      this.#destroyOperationModifiers();
    };
  }

  /**
   * Destroys only the instances created for the current drag operation.
   *
   * Manager-owned instances are left untouched; their lifecycle is handled by
   * the plugin registry when the manager itself is destroyed.
   */
  #destroyOperationModifiers() {
    if (!this.#ownsInstances) {
      return;
    }

    for (const modifier of this.#instances) {
      modifier.destroy();
    }

    this.#instances = [];
    this.#ownsInstances = false;
  }

  #useManagerModifiers() {
    this.#destroyOperationModifiers();

    untracked(() => {
      this.manager.dragOperation.modifiers = this.manager.modifiers;
    });
  }

  #useOperationModifiers(sourceModifiers: Modifiers<T>) {
    this.#destroyOperationModifiers();

    const instances = sourceModifiers.map((entry) => {
      const {plugin, options} = descriptor(entry);
      return new plugin(this.manager, options);
    });

    this.#instances = instances;
    this.#ownsInstances = true;

    untracked(() => {
      this.manager.dragOperation.modifiers = instances;
    });
  }
}
