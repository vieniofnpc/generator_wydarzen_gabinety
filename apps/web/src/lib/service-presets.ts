// Gotowe szablony zabiegów dla wizarda onboardingowego (ceny w zł, orientacyjne)

export interface ServicePreset {
  name: string;
  duration_min: number;
  price: number;
}

export const SERVICE_PRESETS: ServicePreset[] = [
  { name: 'Manicure hybrydowy', duration_min: 90, price: 120 },
  { name: 'Manicure klasyczny', duration_min: 60, price: 80 },
  { name: 'Pedicure', duration_min: 75, price: 130 },
  { name: 'Stylizacja rzęs', duration_min: 120, price: 220 },
  { name: 'Henna brwi i rzęs', duration_min: 30, price: 50 },
  { name: 'Laminacja brwi', duration_min: 60, price: 150 },
  { name: 'Oczyszczanie twarzy', duration_min: 60, price: 180 },
  { name: 'Depilacja woskiem (nogi)', duration_min: 45, price: 90 },
];
