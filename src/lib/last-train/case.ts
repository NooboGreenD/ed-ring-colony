/** A self-contained, untimed case. No accounts, network or ColonialGame state. */
export const SAVE_KEY = 'ed-ring:last-train:case-01:v1';
export const CASE_ID = 'silent-passenger';

export const rooms = [
  {
    id: 'compartment',
    number: '01',
    name: 'Купе № 7',
    subtitle: 'Место исчезновения',
    description:
      'Чай ещё тёплый. На столике лежит раскрытая папка, а на спинке кресла — пальто инженера. За окном только дождь и чёрные горы.',
    objects: [
      {
        id: 'tea',
        label: 'Чашка на столе',
        title: 'Чай с осадком',
        text: 'На дне чашки — белые крупинки. Рядом вскрытая ампула: «Сомнин. Сон наступает через 5 минут». На ободке нет следов борьбы.',
        x: 38,
        y: 62,
        symbol: '◡',
      },
      {
        id: 'folder',
        label: 'Раскрытая папка',
        title: 'Копия акта о тормозах',
        text: 'Инженер Лев Орлов вёз в столицу доказательства подмены тормозных колодок. Под закупками — подпись начальника поезда Виктора Крамера. Подлинник акта исчез.',
        x: 58,
        y: 60,
        symbol: '▱',
      },
      {
        id: 'window',
        label: 'Оконная рама',
        title: 'Запертое окно',
        text: 'Старая краска на шпингалете не повреждена. Окно не открывали. Состав не останавливался с 23:40; наружные двери опечатаны.',
        x: 67,
        y: 29,
        symbol: '⊞',
      },
    ],
  },
  {
    id: 'restaurant',
    number: '02',
    name: 'Вагон-ресторан',
    subtitle: 'Чужое алиби',
    description:
      'Бокалы тихо звенят в такт колёсам. Последний ужин убран, но персонал помнит гораздо больше, чем кажется.',
    objects: [
      {
        id: 'receipt',
        label: 'Чек у стойки',
        title: 'Чек из ресторана',
        text: 'Чек № 48, 00:10: «Анна Белова, ужин». Официант подтверждает: журналистка сидела у него на виду с 23:55 до 00:20, никуда не выходила.',
        x: 33,
        y: 66,
        symbol: '▤',
      },
      {
        id: 'watch',
        label: 'Часы над окном',
        title: 'Точное время',
        text: 'Ресторанные часы сверены с радиосигналом. В 00:05 официант видел, как Крамер нёс чай в спальный вагон. На подносе стояла одна чашка.',
        x: 69,
        y: 24,
        symbol: '◷',
      },
      {
        id: 'telegram',
        label: 'Телеграмма на сиденье',
        title: 'Приглашение журналистке',
        text: '«Анна, передам акт после полуночи. Если передумаю — всё равно опубликуйте копию. Л. Орлов». Журналистка ждала инженера, а не преследовала его.',
        x: 68,
        y: 70,
        symbol: '✉',
      },
    ],
  },
  {
    id: 'service',
    number: '03',
    name: 'Служебный вагон',
    subtitle: 'За закрытой дверью',
    description:
      'Пахнет мокрой шерстью и машинным маслом. В журнале дежурств одна строка аккуратно зачёркнута. Над столом висит связка ключей.',
    objects: [
      {
        id: 'ledger',
        label: 'Журнал ключей',
        title: 'Выдача мастер-ключа',
        text: '23:50 — мастер-ключ от багажного отсека выдан В. Крамеру. Возврат не отмечен. Дубликат опечатан; печать цела.',
        x: 35,
        y: 67,
        symbol: '▤',
      },
      {
        id: 'cabinet',
        label: 'Аптечный шкаф',
        title: 'Недостающая ампула',
        text: 'Не хватает одной ампулы «Сомнина». По журналу шкаф в 23:58 открывал Крамер. Врач Марк Левин сдал аптечный ключ в 23:30.',
        x: 71,
        y: 34,
        symbol: '✚',
      },
      {
        id: 'schedule',
        label: 'Маршрутный лист',
        title: 'Дежурство врача',
        text: 'С 23:50 до 00:25 Левин помогал машинисту с ожогом. Его присутствие подтверждают машинист и кочегар. Переход в локомотив — с другой стороны состава.',
        x: 66,
        y: 69,
        symbol: '▱',
      },
    ],
  },
  {
    id: 'baggage',
    number: '04',
    name: 'Багажный отсек',
    subtitle: 'Конец следа',
    description:
      'Пломба на наружной двери цела. Из-за внутренней перегородки доносится слабый стук. Узкая дверь заперта мастер-ключом: проводник уже идёт за запасным.',
    objects: [
      {
        id: 'scratches',
        label: 'Замок перегородки',
        title: 'Свежие следы на замке',
        text: 'Внутреннюю дверь недавно запирали мастер-ключом. Под ней — обрывок шарфа Орлова. На стук отвечают: инженер жив, но оглушён и не может открыть изнутри.',
        x: 70,
        y: 42,
        symbol: '⚿',
      },
      {
        id: 'button',
        label: 'Предмет у сундука',
        title: 'Пуговица с якорем',
        text: 'Латунная пуговица с якорем зацепилась за обивку. Такие только на кителе начальника поезда. У Крамера не хватает нижней пуговицы.',
        x: 34,
        y: 72,
        symbol: '◉',
      },
      {
        id: 'carbon',
        label: 'Бумага под ящиком',
        title: 'Копирка с акта',
        text: 'На копирке читается: «Крамер получил плату за негодные колодки». Край совпадает с папкой Орлова. Документы принесли сюда вместе с инженером.',
        x: 52,
        y: 66,
        symbol: '▱',
      },
    ],
  },
] as const;

export const suspects = [
  {
    id: 'kramer',
    name: 'Виктор Крамер',
    role: 'Начальник поезда',
    initials: 'ВК',
    detail: 'Безупречный китель. Почти.',
    quote: 'После полуночи я не выходил из служебного вагона. К багажу вообще не подходил.',
    statement: 'kramer-statement',
    topic: 'Где вы были после полуночи?',
    followup: {
      requires: 'watch',
      id: 'kramer-tea',
      topic: 'Официант видел вас с чаем.',
      text: '«Всего лишь отнёс чай. Орлов просил не беспокоить… Хорошо, я выходил. Но багажный вагон здесь при чём?» Крамер отводит взгляд.',
    },
  },
  {
    id: 'anna',
    name: 'Анна Белова',
    role: 'Журналистка',
    initials: 'АБ',
    detail: 'Чернила на пальцах. Билет в один конец.',
    quote:
      'Орлов обещал мне документы. Я ждала его в ресторане с без пяти двенадцать. Он так и не пришёл.',
    statement: 'anna-statement',
    topic: 'Зачем вам был нужен Орлов?',
    followup: {
      requires: 'telegram',
      id: 'anna-copy',
      topic: 'Что он собирался опубликовать?',
      text: '«Мошенничество с тормозами. Ему угрожали увольнением, но он боялся аварии сильнее. Копию я спрятала. Крамер об этом не знает».',
    },
  },
  {
    id: 'levin',
    name: 'Марк Левин',
    role: 'Поездной врач',
    initials: 'МЛ',
    detail: 'Усталые глаза. Запах антисептика.',
    quote:
      'Я был у машиниста: ожог руки. Лекарства сдал до полуночи. От снотворного никто не пропадёт — человека должны были перенести.',
    statement: 'levin-statement',
    topic: 'Мог ли Орлов потерять сознание?',
    followup: {
      requires: 'tea',
      id: 'levin-drug',
      topic: 'Что за осадок в чашке?',
      text: '«Сомнин. Одна ампула усыпит взрослого примерно на час. Сейчас Орлов уже должен просыпаться. Найдите, где его заперли. Я помогу ему, как только откроют дверь».',
    },
  },
] as const;

export const deductions = [
  {
    id: 'lie',
    title: 'Ложь об алиби',
    question: 'Кто покидал служебный вагон после полуночи?',
    pair: ['kramer-statement', 'watch'],
    conclusion:
      'Крамер солгал: в 00:05 он сам принёс чай Орлову. Его алиби опровергнуто независимым свидетелем.',
    hint: 'Сравните слова начальника поезда со временем подачи чая.',
  },
  {
    id: 'method',
    title: 'Способ исчезновения',
    question: 'Как заставили инженера исчезнуть без борьбы?',
    pair: ['tea', 'cabinet'],
    conclusion:
      'Орлова усыпили «Сомнином» из служебной аптечки. Доступ к ампуле в нужный момент был у Крамера.',
    hint: 'Что нашли в чашке и чего не хватает в служебном вагоне?',
  },
  {
    id: 'access',
    title: 'Путь в багажный отсек',
    question: 'У кого были и доступ, и следы присутствия?',
    pair: ['ledger', 'button'],
    conclusion:
      'Крамер взял единственный доступный мастер-ключ и потерял пуговицу у запертой перегородки. Он перенёс Орлова в багажный отсек.',
    hint: 'Соедините запись о ключе с предметом у сундука.',
  },
] as const;

export type RoomId = (typeof rooms)[number]['id'];
export type SuspectId = (typeof suspects)[number]['id'];
export type GameState = {
  version: 1;
  caseId: typeof CASE_ID;
  started: boolean;
  room: RoomId;
  clues: string[];
  statements: string[];
  deductions: string[];
  notes: string;
  solved: boolean;
};
export const newGame = (): GameState => ({
  version: 1,
  caseId: CASE_ID,
  started: false,
  room: 'compartment',
  clues: [],
  statements: [],
  deductions: [],
  notes: '',
  solved: false,
});
export const allClues = rooms.flatMap((room) => [...room.objects]);
export function evidence(
  state: GameState,
): { id: string; title: string; text: string; kind: string }[] {
  return [
    ...allClues
      .filter((clue) => state.clues.includes(clue.id))
      .map((clue) => ({ ...clue, kind: 'Улика' })),
    ...suspects.flatMap((person) => [
      ...(state.statements.includes(person.statement)
        ? [
            {
              id: person.statement,
              title: `Показания: ${person.name}`,
              text: person.quote,
              kind: 'Показания',
            },
          ]
        : []),
      ...(state.statements.includes(person.followup.id)
        ? [
            {
              id: person.followup.id,
              title: `Уточнение: ${person.name}`,
              text: person.followup.text,
              kind: 'Показания',
            },
          ]
        : []),
    ]),
  ];
}
export function inspect(state: GameState, id: string): GameState {
  if (
    !state.started ||
    state.solved ||
    !allClues.some((clue) => clue.id === id) ||
    state.clues.includes(id)
  )
    return state;
  return { ...state, clues: [...state.clues, id] };
}
export function interview(state: GameState, id: string): GameState {
  if (!state.started || state.solved || state.statements.includes(id)) return state;
  const valid = suspects.some(
    (p) =>
      p.statement === id ||
      (p.followup.id === id &&
        state.statements.includes(p.statement) &&
        state.clues.includes(p.followup.requires)),
  );
  return valid ? { ...state, statements: [...state.statements, id] } : state;
}
export function connect(state: GameState, id: string, selected: string[]): GameState {
  const deduction = deductions.find((d) => d.id === id);
  const owned = evidence(state).map((e) => e.id);
  if (
    !state.started ||
    state.solved ||
    !deduction ||
    state.deductions.includes(id) ||
    selected.length !== 2 ||
    !deduction.pair.every((key) => selected.includes(key) && owned.includes(key))
  )
    return state;
  return { ...state, deductions: [...state.deductions, id] };
}
export const theories = [
  {
    id: 'silence',
    title: 'Скрыть подлог тормозов',
    text: 'Усыпил Орлова и запер в багажном отсеке, чтобы забрать акт о мошенничестве.',
  },
  {
    id: 'escape',
    title: 'Инсценировать побег',
    text: 'Помог Орлову покинуть поезд и скрыться от кредиторов.',
  },
  {
    id: 'revenge',
    title: 'Отомстить за статью',
    text: 'Сбросил Орлова с поезда из-за личного конфликта.',
  },
] as const;
export function accuse(
  state: GameState,
  suspect: string,
  theory: string,
  proof: string[],
): { state: GameState; message: string; ok: boolean } {
  if (state.solved) return { state, message: 'Дело уже раскрыто.', ok: true };
  if (state.deductions.length !== deductions.length)
    return { state, message: 'Сначала обоснуйте все три вывода на доске связей.', ok: false };
  if (
    proof.length !== 3 ||
    new Set(proof).size !== 3 ||
    !proof.every((id) => state.clues.includes(id))
  )
    return { state, message: 'Приложите ровно три разные найденные улики.', ok: false };
  if (suspect !== 'kramer' || theory !== 'silence')
    return {
      state,
      message:
        'Версия не объясняет все факты. Проверьте алиби, способ исчезновения и мотив. Расследование можно продолжить.',
      ok: false,
    };
  // Each exhibit must support a different part of the accusation, not three redundant objects.
  if (
    !proof.some((id) => ['folder', 'carbon'].includes(id)) ||
    !proof.some((id) => ['tea', 'cabinet'].includes(id)) ||
    !proof.some((id) => ['ledger', 'button'].includes(id))
  )
    return {
      state,
      message: 'В обвинении нужны улики трёх видов: мотив, способ и доступ к месту сокрытия.',
      ok: false,
    };
  return { state: { ...state, solved: true }, message: 'Обвинение доказано.', ok: true };
}

/** Reconstruct derived facts; never trust solved/deductions from browser storage. */
export function restore(raw: string | null): { state: GameState; invalid: boolean } {
  if (raw === null) return { state: newGame(), invalid: false };
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== 'object') throw new Error('shape');
    const v = value as Record<string, unknown>;
    if (
      v.version !== 1 ||
      v.caseId !== CASE_ID ||
      typeof v.started !== 'boolean' ||
      typeof v.solved !== 'boolean' ||
      typeof v.notes !== 'string' ||
      !rooms.some((r) => r.id === v.room)
    )
      throw new Error('version');
    for (const key of ['clues', 'statements', 'deductions']) {
      if (
        !Array.isArray(v[key]) ||
        (v[key] as unknown[]).length > 50 ||
        !(v[key] as unknown[]).every((id) => typeof id === 'string')
      )
        throw new Error('list');
    }
    let state = {
      ...newGame(),
      started: v.started,
      room: v.room as RoomId,
      notes: v.notes.slice(0, 3000),
    };
    for (const id of v.clues as string[]) state = inspect(state, id);
    // Base statements must be restored before their conditional follow-ups, regardless of order.
    for (let pass = 0; pass < 2; pass++)
      for (const id of v.statements as string[]) state = interview(state, id);
    for (const id of v.deductions as string[]) {
      const d = deductions.find((d) => d.id === id);
      if (d) state = connect(state, id, [...d.pair]);
    }
    if (v.solved) {
      const proof = [
        ['folder', 'carbon'],
        ['tea', 'cabinet'],
        ['ledger', 'button'],
      ].map((group) => group.find((id) => state.clues.includes(id)) ?? '');
      state = accuse(state, 'kramer', 'silence', proof).state;
    }
    return { state, invalid: false };
  } catch {
    return { state: newGame(), invalid: true };
  }
}
