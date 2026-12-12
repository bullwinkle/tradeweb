import { Component, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { Language } from '../language/language';

@Component({
  selector: 'tw-language-switcher',
  imports: [TranslatePipe],
  templateUrl: './language-switcher.html',
  styleUrl: './language-switcher.css',
})
export class LanguageSwitcher {
  protected readonly language = inject(Language);
  protected readonly names = {
    'en-US': 'English',
    'ru-RU': 'Русский',
    'uk-UA': 'Українська',
    'he-IL': 'עברית',
  };
}
