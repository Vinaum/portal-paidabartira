import type { Metadata } from "next";
import Link from "next/link";

import { buttonClass } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { SectionHeading } from "@/components/ui/section-heading";
import { BirthdayCard } from "@/features/aniversarios/components/birthday-card";
import { dayInBrasilia, upcomingBirthdays } from "@/features/aniversarios/dates";
import { listBirthdays } from "@/features/aniversarios/queries";
import {
  addDays,
  dayLabel,
  eventDays,
  isBirthdayOn,
  monthKey,
  monthLabel,
  monthWeeks,
  parseMonth,
  shiftMonth,
} from "@/features/eventos/calendar";
import { EventCard } from "@/features/eventos/components/event-card";
import { MonthCalendar, type CalendarDay } from "@/features/eventos/components/month-calendar";
import { listEvents, listEventsBetween } from "@/features/eventos/queries";
import { fromLocalInput, toLocalInput } from "@/features/eventos/time";
import { requireActiveMember } from "@/lib/auth/session";
import { todayInBrasilia } from "@/lib/format";

export const metadata: Metadata = { title: "Agenda" };

export default async function AgendaPage({ searchParams }: PageProps<"/agenda">) {
  await requireActiveMember();
  const params = await searchParams;
  const listView = params.vista === "lista";
  const today = todayInBrasilia();

  return (
    <div className="flex flex-col gap-6">
      <SectionHeading as="h1" kicker="Área de integrantes" title="Agenda" />
      <nav aria-label="Modo de exibição" className="flex gap-5">
        <Link
          href="/agenda"
          aria-current={listView ? undefined : "page"}
          className={listView ? "underline" : "font-bold underline"}
        >
          Calendário
        </Link>
        <Link
          href="/agenda?vista=lista"
          aria-current={listView ? "page" : undefined}
          className={listView ? "font-bold underline" : "underline"}
        >
          Lista
        </Link>
      </nav>
      {listView ? (
        <AgendaList past={params.passados === "1"} today={today} />
      ) : (
        <AgendaCalendar monthParam={params.mes} today={today} />
      )}
    </div>
  );
}

async function AgendaCalendar({ monthParam, today }: { monthParam: string | string[] | undefined; today: string }) {
  const month = parseMonth(monthParam, today);
  const weeks = monthWeeks(month);
  const firstDay = weeks[0]?.[0] ?? today;
  const lastDay = weeks.at(-1)?.at(-1) ?? today;
  const from = fromLocalInput(`${firstDay}T00:00`) ?? new Date(`${firstDay}T03:00:00Z`).toISOString();
  const to = fromLocalInput(`${addDays(lastDay, 1)}T00:00`) ?? new Date(`${addDays(lastDay, 1)}T03:00:00Z`).toISOString();
  const [events, birthdays] = await Promise.all([listEventsBetween(from, to), listBirthdays()]);

  const days = new Map<string, CalendarDay>();
  const dayEntry = (date: string) => {
    let entry = days.get(date);
    if (!entry) {
      entry = { date, events: [], birthdays: [] };
      days.set(date, entry);
    }
    return entry;
  };
  for (const event of events) {
    const spanned = eventDays(event.starts_at, event.ends_at);
    spanned.forEach((date, index) => {
      if (date < firstDay || date > lastDay) return;
      dayEntry(date).events.push({ event, time: toLocalInput(event.starts_at).slice(11, 16), continues: index > 0 });
    });
  }
  for (const week of weeks) {
    for (const date of week) {
      for (const birthday of birthdays) if (isBirthdayOn(birthday, date)) dayEntry(date).birthdays.push(birthday);
    }
  }

  const monthPrefix = monthKey(month);
  // Na lista, evento de vários dias aparece uma vez: no dia em que começa (ou no
  // dia 1, se começou no mês anterior).
  const firstOfMonth = `${monthPrefix}-01`;
  const monthDays = [...days.values()]
    .filter((day) => day.date.startsWith(monthPrefix))
    .map((day) => ({
      ...day,
      events: day.events.filter((item) => !item.continues || day.date === firstOfMonth),
    }))
    .filter((day) => day.events.length + day.birthdays.length > 0)
    .sort((a, b) => a.date.localeCompare(b.date));
  const previous = shiftMonth(month, -1);
  const next = shiftMonth(month, 1);
  const currentKey = today.slice(0, 7);

  return (
    <section aria-labelledby="mes-atual" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <Link href={`/agenda?mes=${currentKey}`} className={buttonClass("outline")}>
          Hoje
        </Link>
        <Link
          href={`/agenda?mes=${monthKey(previous)}`}
          className={buttonClass("outline")}
          aria-label={`Mês anterior: ${monthLabel(previous)}`}
        >
          <span aria-hidden="true">‹</span>
        </Link>
        <Link
          href={`/agenda?mes=${monthKey(next)}`}
          className={buttonClass("outline")}
          aria-label={`Próximo mês: ${monthLabel(next)}`}
        >
          <span aria-hidden="true">›</span>
        </Link>
        <h2 id="mes-atual" aria-live="polite" className="text-3xl font-semibold first-letter:uppercase">
          {monthLabel(month)}
        </h2>
      </div>

      <MonthCalendar month={month} weeks={weeks} days={days} today={today} />

      <section aria-labelledby="neste-mes" className="flex flex-col gap-4">
        <h2 id="neste-mes" className="text-2xl font-semibold">
          Neste mês
        </h2>
        {monthDays.length === 0 ? (
          <Notice>Nada marcado em {monthLabel(month)}.</Notice>
        ) : (
          <ol className="flex flex-col gap-5">
            {monthDays.map((day) => (
              <li key={day.date} id={`dia-${day.date}`} className="scroll-mt-24">
                <h3 className="mb-2 font-semibold first-letter:uppercase">
                  {dayLabel(day.date)}
                  {day.date === today ? " · hoje" : ""}
                </h3>
                <ul className="flex flex-col gap-3">
                  {day.events.map(({ event }) => (
                    <li key={event.id}>
                      <EventCard event={event} href={`/agenda/${event.id}`} />
                    </li>
                  ))}
                  {day.birthdays.map((birthday) => (
                    <li key={`b-${birthday.memberId}`}>
                      <BirthdayCard birthday={{ ...birthday, date: day.date }} today={today} />
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
        )}
      </section>
    </section>
  );
}

async function AgendaList({ past, today }: { past: boolean; today: string }) {
  const events = await listEvents({ scope: past ? "past" : "upcoming" });
  // Aniversários dos próximos 90 dias entram na lista, intercalados por data.
  const birthdays = past ? [] : upcomingBirthdays(await listBirthdays(), today, 90);
  const items = [
    ...events.map((event) => ({ kind: "event" as const, date: dayInBrasilia(event.starts_at), event })),
    ...birthdays.map((birthday) => ({ kind: "birthday" as const, date: birthday.date, birthday })),
  ].sort((a, b) => a.date.localeCompare(b.date) || (a.kind === "event" ? -1 : 1));

  return (
    <section className="flex flex-col gap-4">
      <nav aria-label="Período" className="flex gap-5">
        <Link
          href="/agenda?vista=lista"
          aria-current={past ? undefined : "page"}
          className={past ? "underline" : "font-bold underline"}
        >
          Próximos
        </Link>
        <Link
          href="/agenda?vista=lista&passados=1"
          aria-current={past ? "page" : undefined}
          className={past ? "font-bold underline" : "underline"}
        >
          Passados
        </Link>
      </nav>
      {items.length === 0 ? (
        <Notice>{past ? "Nenhum evento passado." : "Nenhum evento marcado por enquanto."}</Notice>
      ) : (
        <ul className="flex flex-col gap-3">
          {items.map((item) =>
            item.kind === "event" ? (
              <li key={item.event.id}>
                <EventCard event={item.event} href={`/agenda/${item.event.id}`} />
              </li>
            ) : (
              <li key={`b-${item.birthday.memberId}`}>
                <BirthdayCard birthday={item.birthday} today={today} />
              </li>
            ),
          )}
        </ul>
      )}
    </section>
  );
}
