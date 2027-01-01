import { Component, booleanAttribute, computed, input } from '@angular/core';

/**
 * A route with a point on it, for a value from 0 to 100: the place in the quiz or the agreement with a
 * party. With a label it is an image for screen readers; without one it is decoration and the text
 * next to it has to say the same.
 */
@Component({
  selector: 'app-route-line',
  template: `
    <span class="travelled"></span>
    <span class="point"></span>
  `,
  styleUrl: './route-line.scss',
  host: {
    '[style.--at]': 'at()',
    '[class.animated]': 'animated()',
    '[attr.role]': 'label() ? "img" : null',
    '[attr.aria-label]': 'label()',
    '[attr.aria-hidden]': 'label() ? null : "true"',
  },
})
export class RouteLine {
  readonly value = input.required<number>();
  readonly label = input<string | null>(null);
  /** Moves the point smoothly when the value changes. Never for results: they are not a race. */
  readonly animated = input(false, { transform: booleanAttribute });

  /** Position along the line as a fraction, so the styles can keep the point inside it. */
  protected readonly at = computed(() => Math.min(100, Math.max(0, this.value())) / 100);
}
