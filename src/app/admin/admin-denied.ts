import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';

/** What an admin page shows instead of its content to someone who may not use it. */
@Component({
  selector: 'app-admin-denied',
  imports: [RouterLink],
  template: `
    @if (reason() === 'unauthenticated') {
      <p class="notice" data-testid="login-required">
        Zaloguj się na konto administratora, aby zarządzać quizami.
        <a routerLink="/logowanie">Zaloguj się</a>
      </p>
    } @else {
      <p class="notice error" role="alert" data-testid="forbidden">
        <strong>Brak dostępu.</strong> To konto nie ma uprawnień administratora.
      </p>
    }
  `,
})
export class AdminDenied {
  readonly reason = input.required<'unauthenticated' | 'forbidden'>();
}
