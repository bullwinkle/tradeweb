import { Component } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { ColorSchemeSwitcher } from '@tradeweb/shared-ui';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, ColorSchemeSwitcher],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App {}
