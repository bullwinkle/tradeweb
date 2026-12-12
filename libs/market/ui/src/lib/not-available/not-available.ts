import { Component } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';

/** A value that cannot be computed yet: a dash for sighted users, words for screen readers. */
@Component({
  selector: 'tw-not-available',
  imports: [TranslatePipe],
  templateUrl: './not-available.html',
  styleUrl: './not-available.css',
})
export class NotAvailable {}
