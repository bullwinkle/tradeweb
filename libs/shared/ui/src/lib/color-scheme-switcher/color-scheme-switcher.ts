import { Component, inject } from '@angular/core';
import { translate, TranslatePipe } from '@ngx-translate/core';
import { ColorScheme, type ColorSchemePreference } from '../color-scheme/color-scheme';

let nextId = 0;

/**
 * Light, dark or system colour scheme as a native radio group: arrow keys move between options and
 * each choice applies immediately. The system option names the scheme it currently resolves to.
 */
@Component({
  selector: 'tw-color-scheme-switcher',
  imports: [TranslatePipe],
  templateUrl: './color-scheme-switcher.html',
  styleUrl: './color-scheme-switcher.css',
})
export class ColorSchemeSwitcher {
  readonly #colorScheme = inject(ColorScheme);

  protected readonly group = `tw-color-scheme-${nextId++}`;
  protected readonly preference = this.#colorScheme.preference;
  protected readonly systemLabel = translate(() =>
    this.#colorScheme.system() === 'dark' ? 'shell.systemDark' : 'shell.systemLight',
  );

  protected select(preference: ColorSchemePreference): void {
    this.#colorScheme.select(preference);
  }
}
