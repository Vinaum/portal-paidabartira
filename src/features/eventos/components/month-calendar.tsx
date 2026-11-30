import Link from "next/link";

import type { Birthday } from "@/features/aniversarios/dates";

import { WEEKDAYS, dayLabel, monthLabel, type MonthRef } from "../calendar";
import type { EventRow } from "../queries";

export type CalendarDay = {
  date: string;
  events: { event: EventRow; time: string | null; continues: boolean }[];
  birthdays: Birthday[];
};

const VISIBLE = 3;

/**
 * Grade do mês, como no Google Agenda: cada dia com os eventos (link para a
 * página do evento) e os aniversários. Em telas estreitas a célula mostra só a
 * contagem e o dia leva à lista do mês, logo abaixo.
 */
export function MonthCalendar({
  month,
  weeks,
  days,
  today,
}: {
  month: MonthRef;
  weeks: string[][];
  days: Map<string, CalendarDay>;
  today: string;
}) {
  const monthPrefix = `${month.year}-${String(month.month).padStart(2, "0")}`;
  return (
    <div className="overflow-hidden rounded-2xl border border-sepia bg-papel shadow-cartao">
      <table className="w-full table-fixed border-collapse border-hidden">
        <caption className="sr-only">Calendário de {monthLabel(month)}</caption>
        <thead>
          <tr>
            {WEEKDAYS.map((weekday) => (
              <th
                key={weekday.short}
                scope="col"
                className="border border-sepia py-2 text-center rotulo text-sepia-escuro"
              >
                <abbr title={weekday.long} className="no-underline">
                  {weekday.short}
                </abbr>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week) => (
            <tr key={week[0]}>
              {week.map((date) => {
                const day = days.get(date);
                const inMonth = date.startsWith(monthPrefix);
                const isToday = date === today;
                const total =
                  (day?.events.length ?? 0) + (day?.birthdays.length ?? 0);
                const shown = day?.events.slice(0, VISIBLE) ?? [];
                const birthdaysShown = (day?.birthdays ?? []).slice(
                  0,
                  Math.max(0, VISIBLE - shown.length),
                );
                const hidden = total - shown.length - birthdaysShown.length;
                const dayNumber = Number(date.slice(8));
                return (
                  <td
                    key={date}
                    aria-current={isToday ? "date" : undefined}
                    className={`h-16 border border-sepia p-1 align-top md:h-28 ${inMonth ? "" : "bg-creme/60 text-sepia-escuro"}`}
                  >
                    <div className="flex items-center justify-between">
                      {total > 0 && inMonth ? (
                        <a
                          href={`#dia-${date}`}
                          aria-label={`${dayLabel(date)}: ${total} ${total === 1 ? "item" : "itens"}`}
                          className={`inline-flex size-7 items-center justify-center rounded-full text-sm font-semibold underline-offset-2 hover:underline ${isToday ? "bg-verde text-white" : ""}`}
                        >
                          {dayNumber}
                        </a>
                      ) : (
                        <span
                          aria-label={dayLabel(date)}
                          className={`inline-flex size-7 items-center justify-center rounded-full text-sm ${isToday ? "bg-verde font-semibold text-white" : ""}`}
                        >
                          {dayNumber}
                        </span>
                      )}
                      {total > 0 ? (
                        <span
                          aria-hidden="true"
                          className="rounded-full bg-verde px-1.5 text-xs font-semibold text-white md:hidden"
                        >
                          {total}
                        </span>
                      ) : null}
                    </div>
                    <ul className="mt-1 hidden flex-col gap-0.5 md:flex">
                      {shown.map(({ event, time, continues }) => (
                        <li key={event.id}>
                          <Link
                            href={`/agenda/${event.id}`}
                            title={event.title}
                            className={`block truncate rounded-sm px-1 text-xs leading-5 hover:brightness-95 ${
                              event.status === "cancelled"
                                ? "bg-sepia/30 text-sepia-escuro line-through"
                                : "bg-verde text-white"
                            }`}
                          >
                            {time && !continues ? (
                              <span className="font-semibold">{time} </span>
                            ) : null}
                            {continues ? (
                              <span aria-label="continuação">↳ </span>
                            ) : null}
                            {event.title}
                            {event.status === "cancelled" ? (
                              <span className="sr-only"> (cancelado)</span>
                            ) : null}
                          </Link>
                        </li>
                      ))}
                      {birthdaysShown.map((birthday) => (
                        <li
                          key={birthday.memberId}
                          title={`Aniversário de ${birthday.name}`}
                          className="truncate rounded-sm border border-sepia px-1 text-xs leading-5"
                        >
                          <span aria-hidden="true">🎂 </span>
                          <span className="sr-only">Aniversário de </span>
                          {birthday.name}
                        </li>
                      ))}
                      {hidden > 0 ? (
                        <li>
                          <a
                            href={`#dia-${date}`}
                            className="px-1 text-xs font-semibold underline"
                          >
                            +{hidden} {hidden === 1 ? "outro" : "outros"}
                          </a>
                        </li>
                      ) : null}
                    </ul>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
