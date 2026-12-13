# 90 SECONDS — механическая спецификация для разработки

Интерактивная игра-фильм выживания на FastPAN2. Игрок пишет действия текстом, движок решает исход по состоянию мира, FastPAN2 генерирует видео последствия, в финале ИИ разбирает решения игрока.

Этот документ это задание для ИИ-разработчика. Строй по нему сверху вниз, не меняя архитектуру.

---

## 0. Главный архитектурный принцип

Три роли, не смешивать:

1. **Game Engine (LLM + код)** — мозг и память мира. Держит состояние, решает исходы, придумывает осложнения. Единственный источник правды.
2. **Prompt Builder (код)** — собирает промпт для FastPAN2 из состояния и решённого исхода. Все ограничения мира вставляются в каждый промпт явно.
3. **FastPAN2 (Reactor API)** — камера. Рисует заказанную сцену. Ничего не решает и ничего не помнит.

Причина разделения, проверенная тестами 13.12.2026: FastPAN2 не показывает аварии без явной подсказки в промпте (0 из 12), но надёжно рисует заказанный исход (2 из 2). Поэтому исход всегда решает движок, модель только визуализирует.

## 1. Сценарий MVP

Пожар в квартире. Игрок просыпается от дыма. Цель: выбраться живым за 5 решений.

Фиксированные факты мира (задаются до старта, не меняются):
- Огонь на кухне, растёт каждый ход
- Входная дверь заблокирована огнём и дымом, пройти нельзя
- Лифт не работает, пользоваться нельзя
- Окно в спальне заклинило, открывается только после усилия или инструмента
- Мокрое полотенце в ванной снижает урон от дыма
- Телефон на тумбочке, вызов спасателей повышает шанс финала через окно

Локации: `bedroom`, `hallway`, `bathroom`, `kitchen_door`, `window`, `balcony`, `outside`.
Старт: `bedroom`.

Финалы:
- `escaped_window` — выбрался через окно или балкон, лучший финал при вызове спасателей
- `rescued` — дождался спасателей в безопасной зоне с мокрым полотенцем
- `failed_smoke` — кислород закончился
- `failed_fire` — пошёл в огонь или лифт

## 2. Состояние игры

```json
{
  "turn": 0,
  "max_turns": 5,
  "time_left_sec": 90,
  "oxygen": 100,
  "location": "bedroom",
  "fire_level": 1,
  "smoke_level": 1,
  "inventory": [],
  "flags": {
    "front_door_blocked": true,
    "elevator_dead": true,
    "window_jammed": true,
    "called_rescue": false,
    "wet_towel": false,
    "window_open": false
  },
  "history": []
}
```

Правила изменения состояния (код, не LLM):
- Каждый ход: `time_left_sec -= 15`, `fire_level += 1` каждые 2 хода, `smoke_level = fire_level`
- Кислород: `-10 * smoke_level` за ход, с мокрым полотенцем вдвое меньше
- `oxygen <= 0` → финал `failed_smoke`
- `turn == max_turns` и игрок не снаружи → финал по флагам: вызвал спасателей и в безопасной зоне → `rescued`, иначе `failed_smoke`
- Локация `outside` → финал `escaped_window` немедленно

## 3. Ход игры, пошагово

1. Игрок вводит действие свободным текстом. Пустой ввод запрещён.
2. **Action Parser (LLM)** классифицирует текст в одно действие из списка ниже и возвращает JSON. Если текст абсурден, возвращает `other` с описанием, движок трактует как потраченный ход с последствиями.
3. **Engine (код)** проверяет действие против состояния и флагов, определяет исход: `success`, `blocked`, `dangerous`, `fatal`, и обновляет состояние.
4. **Complication (LLM, опционально)** с вероятностью по сценарию добавляет осложнение, если оно не противоречит флагам. Осложнение записывается в состояние и в промпт.
5. **Prompt Builder (код)** собирает промпт видео из шаблона раздела 6.
6. **FastPAN2** генерирует клип 5–10 секунд. Таймаут 90 секунд, при таймауте или ошибке берётся fallback-клип из библиотеки по ключу исхода.
7. **UI** показывает клип, обновлённый HUD (время, кислород, локация), текст исхода одной строкой.
8. Ход пишется в `history`: ввод игрока, действие, исход, состояние после.
9. Если финал достигнут, переход к разбору (раздел 8).

Действия парсера:
`go_front_door`, `go_window`, `open_window`, `break_window`, `go_bathroom`, `wet_towel`, `call_rescue`, `use_elevator`, `go_kitchen`, `crawl_low`, `shout_help`, `wait`, `other`.

Таблица исходов (код):
- `go_front_door` → `blocked`, урон кислороду x2, подсказка про дым
- `use_elevator` → `fatal`, финал `failed_fire`
- `go_kitchen` → `dangerous`, большой урон, возврат в hallway
- `open_window` при `window_jammed` → `blocked` первый раз, флаг подсказки про инструмент; второй раз или `break_window` → `success`, `window_open=true`
- `go_window` при `window_open` → локация `balcony`, следующий ход `outside` при `called_rescue` или сразу с риском
- `wet_towel` в bathroom → флаг, снижение урона
- `call_rescue` при телефоне → флаг, время хода меньше
- `crawl_low` → снижение урона от дыма на этот ход
- `wait` → время и кислород тратятся, огонь растёт

## 4. Промпты LLM

### Action Parser
```text
You classify a player's free-text action in a fire survival game.
Return JSON only: {"action": "<one of the list>", "detail": "<short>"}.
Actions: go_front_door, go_window, open_window, break_window, go_bathroom,
wet_towel, call_rescue, use_elevator, go_kitchen, crawl_low, shout_help,
wait, other.
Player text: "{player_input}"
Current location: {location}. Turn: {turn}.
```

### Complication generator
```text
You are the game master of a fire survival game. Given the state and the
player's action, optionally add ONE complication that makes survival harder
but still possible. It must not contradict these fixed facts:
front door blocked by fire, elevator dead, window jammed until forced.
Return JSON only: {"complication": "<text or null>", "state_patch": {}}.
State: {state_json}. Action: {action}.
```

### Debrief (финальный разбор)
```text
You are a fire safety instructor reviewing a player's decisions in a
simulated apartment fire. History: {history_json}. Ending: {ending}.
Return JSON only:
{
 "score": 0-100,
 "verdict": "<one sentence>",
 "decisions": [{"turn":1,"player_did":"...","assessment":"good|risky|fatal","why":"...","better":"..."}],
 "top_3_lessons": ["...","...","..."],
 "real_world_rule": "<one rule to remember in a real fire>"
}
Be specific to the player's actual choices. No generic advice.
```

## 5. Состояние в промпте видео

Каждый промпт FastPAN2 обязан содержать блок ограничений, дословно:

```text
Fixed world facts, must stay true in every frame: the front door is blocked
by fire and thick smoke and cannot be opened. The elevator is dead.
Smoke fills the upper half of the room. One person only. Fixed camera,
incident-record style, timestamp overlay feel, realistic apartment interior.
```

Без этого блока модель забудет ограничения. Это не опция.

## 6. Шаблон промпта FastPAN2

```text
Starting frame: {start_image_description}.
{fixed_world_facts}
Timed action sequence:
0-3s: {action_start}
3-7s: {action_middle}
7-10s: {outcome_visual}
Camera: fixed wide shot, no cuts, slight handheld shake.
Style: realistic, dim emergency lighting, smoke, orange fire glow from kitchen.
Negative: no text, no subtitles, no extra people, no cartoon, no clean air.
```

Примеры исходов для `outcome_visual`:
- blocked door: `the person reaches the front door, recoils from flames and smoke, turns back coughing`
- window jammed: `the person pulls the window handle with both hands, it does not move, smoke thickens`
- break window: `the person strikes the window with a chair, glass cracks and breaks, fresh air rushes in`
- fatal elevator: `the person enters the elevator, doors close, smoke pours through the gap, lights flicker out`
- escape: `the person climbs through the broken window onto the balcony, firefighters' ladder rises into frame`

## 7. Fallback-библиотека клипов

До сборки игры прегенерировать клипы по ключам и положить в `public/clips/`:
`intro.mp4`, `blocked_door.mp4`, `window_jammed.mp4`, `break_window.mp4`,
`wet_towel.mp4`, `call_rescue.mp4`, `elevator_fatal.mp4`, `kitchen_danger.mp4`,
`escape_window.mp4`, `rescued.mp4`, `failed_smoke.mp4`, `wait.mp4`.

Правило: живой запрос к FastPAN2 делается всегда, но если он дольше 90 секунд, упал или заблокирован guardrails, UI показывает fallback-клип того же ключа. Игра никогда не висит в ожидании.

## 8. Экран разбора

После финала:
- Большой штамп исхода: ESCAPED / RESCUED / DID NOT MAKE IT
- Оценка 0–100 крупной цифрой
- Таблица решений по ходам: что сделал, оценка good/risky/fatal, что надо было
- Топ-3 урока и одно правило для реального пожара
- Кнопка PLAY AGAIN, кнопка SHARE RESULT для поста

## 9. UI и дизайн

Стиль: инцидентный отчёт, не ИИ-продукт. Бумажный фон #F2EFE6, чернила #141310, сигнальный красный #D92B1F, зелёный #1E7A46. Острые углы, чертёжная сетка, моноширинные подписи, таймкоды, штампы. Никаких градиентов, стекла и скруглённых карточек.

Экраны:
1. **Start:** заголовок 90 SECONDS, стартовый кадр, одна кнопка START. Подпись: You wake up to smoke. You have 5 decisions.
2. **Game:** видео по центру, HUD сверху (TIME, OXYGEN шкалой, LOCATION), поле ввода действия снизу, история ходов сбоку строками журнала.
3. **Debrief:** раздел 8.

HUD обновляется с анимацией шкал. Кислород ниже 30: красная виньетка по краям экрана, пульс.

## 10. Структура кода

```
src/
  engine/state.ts        — состояние, правила, таблица исходов
  engine/parser.ts       — LLM классификация действия
  engine/complications.ts— LLM осложнения
  engine/debrief.ts      — LLM финальный разбор
  video/promptBuilder.ts — шаблон промпта + блок ограничений
  video/fastpan.ts       — клиент Reactor API, таймаут, fallback
  ui/Start.tsx, Game.tsx, Debrief.tsx, Hud.tsx
public/clips/            — fallback-библиотека
```

LLM ключ участника из env. Ключ Reactor из env, кредиты организаторов.

## 11. Порядок сборки и контрольные точки

1. **Тест-гейт 1 (15 мин):** сгенерировать один клип пожара. Guardrails блокируют или клип дольше 2 минут → сценарий меняется на землетрясение, остальная механика та же.
2. Движок и таблица исходов без видео, игра проходится текстом. Проверка: все 4 финала достижимы.
3. Парсер действий на LLM. Проверка: 10 разных формулировок одного действия классифицируются верно.
4. Прегенерация fallback-клипов, 12 штук.
5. UI трёх экранов по дизайн-системе раздела 9.
6. Живой FastPAN2 в цикле с fallback по таймауту.
7. Разбор финала.
8. **Заморозка 15:30.** Дальше только демо-видео, дек, пост, сабмит до 16:45. Дедлайн 17:00 жёсткий.

## 12. Критерии готовности

- [ ] Игра проходится от старта до финала без зависаний
- [ ] Свободный текст действия работает, абсурдный ввод не ломает игру
- [ ] Закрытая дверь остаётся закрытой во всех клипах
- [ ] HUD время и кислород меняются каждый ход
- [ ] Все 4 финала достижимы
- [ ] Разбор ссылается на конкретные решения игрока
- [ ] Fallback срабатывает при отключённом API
- [ ] Пост на X с тегом @IFM_AI выложен в обед
- [ ] Сабмит отправлен до 16:45

## 13. Питч

You wake up to smoke. You have ninety seconds and five decisions, and you type what you do, in your own words. A game engine tracks the fire, the smoke and your oxygen, and FastPAN2 shows you the consequence of every choice on video. The front door is blocked. The elevator is dead. Most people make one fatal mistake. When it ends, an instructor reviews every decision you made and tells you how to survive the real thing. This is a survival trainer you play like a movie, built on a world model that renders your future before you live it.
