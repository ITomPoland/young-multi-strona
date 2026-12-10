// Single source of truth for S7: LOST MEDIA CD (DVD Box · sklep.yfl.pl)
import { LOST_MEDIA_OUT } from './lostMedia';

export const LOST_MEDIA_PRODUCT = {
  id: 'lost-media-cd',
  code: 'YFL // LM-DVD-01',
  kicker: LOST_MEDIA_OUT ? 'JUŻ JEST · 11.12.2026' : 'PRZEDSPRZEDAŻ · 11.12.2026',
  title: 'LOST MEDIA CD',
  edition: 'DVD BOX EDITION',
  price: '59,00 ZŁ',
  taxNote: 'Z WLICZONYMI PODATKAMI · WYSYŁKA: DRUGI TYDZIEŃ GRUDNIA 2026',
  note: 'Fizyczne wydanie albumu Young Multiego w kolekcjonerskim pudełku DVD z książeczką kliniczną. Obróć pudełko 360°, aby zobaczyć tył z tracklistą lub otwórz je, aby zajrzeć do środka.',
  specs: [
    'DVD BOX · FIZYCZNE WYDANIE CD',
    'KSIĄŻECZKA (BOOKLET) W ŚRODKU',
    'WYPRODUKOWANO W POLSCE'
  ],
  cta: 'ZAMÓW NA SKLEP.YFL.PL',
  link: 'https://sklep.yfl.pl/products/lost-media-cd-przedsprzedaz',
  secondaryCta: 'LIMITED BOX (499 ZŁ) I PEŁNY DROP',
  secondaryLink: 'https://sklep.yfl.pl/products/lost-media-limited-box-przedsprzedaz',
  // (S7, as set on the page: normal case, one sentence instead of a spec list)
  presale: LOST_MEDIA_OUT ? 'Już jest, premiera 11.12.2026' : 'Przedsprzedaż, premiera 11.12.2026',
  desc: 'Album na CD w pudełku DVD, z książeczką. Wysyłka w grudniu.',
  priceShort: '59 zł',
  limited: 'Limitowany box, 499 zł'
};
