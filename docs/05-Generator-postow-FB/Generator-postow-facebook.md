---
tags: [generator-postow, facebook, szablony]
---

# Generator postów na Facebooka

Niezależna od bota funkcja panelu administracyjnego: pozwala właścicielce wygenerować gotową treść posta informującego o wolnych terminach na dany zabieg, do ręcznego wklejenia na Facebooku (np. w grupie lokalnej). System **nie publikuje** postów automatycznie.

Zobacz też: [[Schemat-bazy-danych]], [[API-endpointy]]

## Model danych

- **`post_templates`** — globalne, wersjonowane szablony (nie per-tenant). Kolumny: `code` (np. `FB_NEUTRAL_V1`), `style` (`neutral`/`sales`/`short`), `structure_json`, `rules_json`, `is_active`.
- **`generated_posts`** — per-tenant historia wygenerowanych postów: `template_id`, `service_id`, `date`, wyrenderowana `content`, `slot_ids[]`, `status` (`draft`/`copied`), `metadata` (nazwa zabiegu, liczba slotów, czas generacji).

Pełny opis kolumn: [[Schemat-bazy-danych]].

## Trzy style szablonów (zaseedowane w migracji 003)

| Kod | Styl | Charakterystyka |
|---|---|---|
| `FB_NEUTRAL_V1` | Neutralny / Informacyjny | Lista terminów z prefiksem "⏰ Dostępne godziny", format daty pełny polski (`long_pl`) |
| `FB_SALES_V1` | Sprzedażowy / Emocjonalny | Dodatkowa linia emocjonalna (`emotion_line`), format daty skrócony (`short_pl`) |
| `FB_SHORT_V1` | Krótki / Szybki (mobile-first) | Terminy w jednej linii oddzielone `\|` zamiast listy |

## Struktura szablonu (`structure_json` / `PostTemplateStructure`)

```jsonc
{
  "header": "📅 Nowe dostępne terminy – {{service_name}}",
  "date_line": "📍 {{date_label}}",
  "slots_block": {
    "type": "list",          // lub "inline"
    "prefix": "⏰ Dostępne godziny:",
    "item": "• {{slot}}",
    "max_items": 3,
    "overflow": "+ inne dostępne terminy"
  },
  "emotion_line": "opcjonalna linia emocjonalna (tylko styl sales)",
  "cta": "📩 Rezerwacja przez wiadomość prywatną..."
}
```

Reguły renderowania (`rules_json` / `PostTemplateRules`): `max_slots` (limit widocznych terminów), `group_by: "day"`, `date_format` (`long_pl` / `short_pl`), `sort` (`asc`/`desc`).

## Silnik renderowania (`post.service.ts::renderTemplate`)

1. Sortuje sloty wg `rules.sort`.
2. Ogranicza do `rules.max_slots`, resztę oznacza jako "overflow" (dopisuje linię `overflow` jeśli są dodatkowe terminy).
3. Podstawia placeholdery: `{{service_name}}` w nagłówku, `{{date_label}}`/`{{date_short}}` w linii daty (formatowane po polsku przez `dayjs` z lokalizacją `pl`), `{{slot}}` dla każdej pozycji (format `HH:mm–HH:mm`).
4. Renderuje blok slotów jako listę (`type: "list"`, jeden wiersz na termin) albo inline (`type: "inline"`, terminy oddzielone separatorem, np. `|`).
5. Dokleja opcjonalną linię emocjonalną i CTA.
6. Składa całość jako tekst wieloliniowy (`\n`-separated).

## Przepływ generowania (`POST /api/v1/posts/generate`)

1. Wejście: `template_id`, `service_id`, `date` (YYYY-MM-DD), `slot_ids[]` (min. 1).
2. Pobranie szablonu, zabiegu i slotów (weryfikacja przynależności do `tenant_id`).
3. Wyrenderowanie treści.
4. **Upsert po kluczu logicznym** `(tenant_id, template_id, service_id, date)` — jeśli post dla tej kombinacji już istnieje, jest **aktualizowany** (nowa treść, nowe `slot_ids`, status wraca do `draft`), zamiast tworzenia duplikatu.

## Status posta

`draft` (domyślny po wygenerowaniu) → `copied` (ustawiane przez `PATCH /posts/:id/status`, gdy właścicielka skopiuje treść do schowka na froncie; zapisuje `copied_at`).

## RLS

`generated_posts` ma polityki RLS analogiczne do innych tabel per-tenant (SELECT/INSERT/UPDATE ograniczone do `tenant_id` właściciela). `post_templates` jest tabelą globalną bez RLS ograniczającego per-tenant (szablony są współdzielone między wszystkimi salonami).
