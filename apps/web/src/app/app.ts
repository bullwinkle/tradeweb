import { Component, inject } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { ColorSchemeSwitcher, LanguageSwitcher } from '@tradeweb/shared-ui';

@Component({
  selector: 'app-root',
  imports: [
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    ColorSchemeSwitcher,
    LanguageSwitcher,
    TranslatePipe,
  ],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App {
  protected readonly lastNavigation = inject(Router).lastSuccessfulNavigation;
}
