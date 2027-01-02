import { ResultImageInput, resultImageContent } from './result-image-content';

const input: ResultImageInput = {
  quizTitle: 'Sejm X kadencji',
  parties: [
    { id: 4, name: 'Delta', percent: 63, counted: 8 },
    { id: 2, name: 'Beta', percent: 63, counted: 5 },
    { id: 1, name: 'Alfa', percent: 0, counted: 8 },
    { id: 3, name: 'Gamma', percent: null, counted: 0 },
  ],
  answered: 8,
  total: 20,
  date: new Date(2027, 0, 2, 23, 30),
  saved: false,
  isSample: false,
};

describe('resultImageContent', () => {
  it('describes a fresh result', () => {
    expect(resultImageContent(input)).toMatchObject({
      brand: 'Z kim mi po drodze',
      title: 'Sejm X kadencji',
      date: 'Wynik z 02.01.2027',
      answers: 'Twoje odpowiedzi: 8 z 20 pytań',
      sampleNote: null,
      savedNote: null,
      disclaimer: 'To orientacyjna wskazówka, a nie rekomendacja.',
      invitation: {
        question: 'Ciekawy swojego wyniku?',
        call: 'Sprawdź swoje poglądy już teraz',
        address: 'quiz.demokratia.pl',
      },
    });
  });

  it('keeps every party in the order given, also for a tie, with 0% and "brak danych"', () => {
    expect(resultImageContent(input).parties).toEqual([
      { name: 'Delta', value: '63%', percent: 63, basis: 'na podstawie 8 z 8 pytań' },
      { name: 'Beta', value: '63%', percent: 63, basis: 'na podstawie 5 z 8 pytań' },
      { name: 'Alfa', value: '0%', percent: 0, basis: 'na podstawie 8 z 8 pytań' },
      {
        name: 'Gamma',
        value: 'brak danych',
        percent: null,
        basis: 'Partia nie ma stanowiska w żadnym z pytań, na które padła Twoja odpowiedź.',
      },
    ]);
  });

  it('speaks about the past for a saved result and says the quiz may have changed', () => {
    const content = resultImageContent({
      ...input,
      saved: true,
      date: '2026-11-29T10:00:00.000Z',
    });
    expect(content.date).toBe('Wynik zapisany 29.11.2026');
    expect(content.savedNote).toBe('Treść quizu mogła się zmienić od czasu zapisu.');
    expect(content.parties[3].basis).toContain('Partia nie miała stanowiska');
  });

  it('marks a sample quiz', () => {
    expect(resultImageContent({ ...input, isSample: true }).sampleNote).toContain(
      'Quiz przykładowy',
    );
  });
});
