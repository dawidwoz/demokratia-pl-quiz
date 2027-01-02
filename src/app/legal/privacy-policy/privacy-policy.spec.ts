import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { LEGAL_REVIEWED, PRIVACY_CONTACT, TERMS_VERSION } from '../legal.config';
import { PrivacyPolicy } from './privacy-policy';

describe('PrivacyPolicy', () => {
  let fixture: ComponentFixture<PrivacyPolicy>;
  let el: HTMLElement;
  const text = () => el.textContent ?? '';

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [PrivacyPolicy], providers: [provideRouter([])] });
    fixture = TestBed.createComponent(PrivacyPolicy);
    el = fixture.nativeElement;
    fixture.detectChanges();
  });

  it('has a title and states the version it applies to', () => {
    expect(el.querySelector('h1')?.textContent).toContain('Polityka Prywatności');
    expect(text()).toContain(`Wersja ${TERMS_VERSION}`);
  });

  it('shows the draft banner while the texts are not reviewed, and hides it once they are', () => {
    fixture.componentInstance.reviewed.set(false);
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="draft-banner"]')?.textContent).toContain(
      'Wersja robocza',
    );
    fixture.componentInstance.reviewed.set(true);
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="draft-banner"]')).toBeNull();
  });

  it('follows LEGAL_REVIEWED from the legal config by default', () => {
    expect(el.querySelector('[data-testid="draft-banner"]') !== null).toBe(!LEGAL_REVIEWED);
  });

  it('shows the contact from the legal config', () => {
    expect(el.querySelector('[data-testid="contact"]')?.textContent).toContain(PRIVACY_CONTACT);
  });

  it('states what is stored, for how long, and where', () => {
    const body = text();
    for (const fact of [
      'adres e-mail i skrót hasła',
      'Odpowiedzi w quizie nie są zapisywane',
      'Nie zapisujemy go w bazie danych',
      'po 7 dniach',
      '30 minutach bezczynności',
      'do 31 dni',
      'Prociv Sp. z o.o.',
      'Gdańsk i Gdynia',
      '__Host-sid',
      'Prezesa Urzędu Ochrony Danych Osobowych',
      'Nie wysyłamy wiadomości marketingowych',
    ]) {
      expect(body).toContain(fact);
    }
  });

  it('describes saved results: what is kept, on what basis, for how long, and how to withdraw', () => {
    const body = text().replace(/\s+/g, ' ');
    for (const fact of [
      'zapisane wyniki quizów',
      'procent zgodności z każdą partią',
      'Nie zapisujemy ich także wtedy',
      'art. 9 ust. 2 lit. a',
      'może ujawniać Twoje poglądy polityczne',
      '365 dni od zapisu',
      'najwyżej 10 ostatnich wyników każdego quizu',
      'Usunięcie konta usuwa wszystkie zapisane wyniki',
      'usuwając ten wynik na stronie „Moje wyniki”',
    ]) {
      expect(body).toContain(fact);
    }
  });

  it('says that only the chosen theme is kept in the browser, and how to remove it', () => {
    const body = text().replace(/\s+/g, ' ');
    expect(body).toContain('zapamiętujemy ten wybór w pamięci lokalnej Twojej przeglądarki');
    expect(body).toContain('wracając do motywu systemowego');
    expect(body).toContain('Niczego więcej w pamięci lokalnej nie zapisujemy');
  });

  it('describes deleting the account: on its own page or on request, at once, with one mail', () => {
    const body = text().replace(/\s+/g, ' ');
    for (const fact of [
      'Konto możesz usunąć samodzielnie na stronie „Twoje konto”',
      'od razu konto, zapisane wyniki i sesje',
      'jedną wiadomość z potwierdzeniem',
      'Możesz też poprosić nas o usunięcie konta',
      'ustawienie hasła, potwierdzenie usunięcia konta',
      'znika po wylogowaniu lub usunięciu konta',
    ]) {
      expect(body).toContain(fact);
    }
    expect(body).not.toContain('jest planowane');
    expect(el.querySelector('a[href="/konto"]')).not.toBeNull();
  });

  it('links to the Regulamin', () => {
    expect(el.querySelector('a[href="/regulamin"]')).not.toBeNull();
  });
});
